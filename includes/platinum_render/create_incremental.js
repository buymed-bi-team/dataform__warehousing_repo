// Default filter for `ignore_deletion: true` when no custom ignore_query is given:
// skip the bulk delete events ingested during this window.
const DEFAULT_IGNORE_DELETION_QUERY = `AND NOT (action = 'd' AND ingest_time BETWEEN '2026-04-19 17:00:00' AND '2026-04-26 17:00:00')`;

// created_date of a record (VN time). NULL created time (e.g. delete events) -> 2099-01-01.
const createdDateExpr = (config) =>
  `IFNULL(DATE(DATETIME(${config.createdTime}, 'Asia/Ho_Chi_Minh')), DATE '2099-01-01')`;

// Latest version of a record wins.
// (action priority `IF (action='d',3, IF (action='u',2,1)) DESC` intentionally disabled)
const latestOrder = (config) => `synced_at DESC, ${config.lastUpdatedTime} DESC`;

// Silver rows re-read by the main query (buffer before the checkpoint).
const INGEST_WINDOW = `ingest_time > Ingest_checkpoint - INTERVAL 3 HOUR`;

function createIncremental_preOps({
  config,
  ctx,
  ingestCutOffInterval = ``,
  ignore_query = ``,
}) {
  if (!ctx.incremental()) return ``;

  const silver = `${config.source_schema}.${config.tableName}`;
  const checkpointQuery = (where = ``) => `(
            SELECT MAX(ingest_time) - INTERVAL 1 HOUR FROM ${ctx.self()}
            ${where}
        )`;

  // The fallback only differs from the first query when a cut-off is applied.
  const checkpoint = ingestCutOffInterval
    ? `
        SET Ingest_checkpoint = ${checkpointQuery(`WHERE created_date >= CURRENT_DATE() - ${ingestCutOffInterval}`)};
        IF Ingest_checkpoint IS NULL THEN
            SET Ingest_checkpoint = ${checkpointQuery()};
        END IF;`
    : `
        SET Ingest_checkpoint = ${checkpointQuery()};`;

  return `
        # Incremental
        DECLARE has_new_data BOOLEAN;
        DECLARE has_delete_data BOOLEAN;
        DECLARE Ingest_checkpoint TIMESTAMP;
        DECLARE checkpoint_date ARRAY<DATE>;
        ${checkpoint}

        -- Scan silver ONCE; everything below is derived from this small temp table
        CREATE TEMP TABLE new_records AS (
            SELECT DISTINCT
                mg_id,
                action = 'd' AS is_deleted,
                ${createdDateExpr(config)} AS created_date
            FROM ${silver}
            WHERE ingest_time > Ingest_checkpoint
            ${ignore_query}
        );

        SET ( has_new_data, has_delete_data, checkpoint_date ) = (
            SELECT AS STRUCT
                COUNT(1) > 0                AS has_new_data,    -- any silver data after the last platinum refresh
                COUNTIF(is_deleted) > 0     AS has_delete_data,
                ARRAY_AGG(DISTINCT created_date) AS checkpoint_date
            FROM new_records
        );

        IF ( has_new_data ) THEN
            IF ( has_delete_data ) THEN
                -- Delete events carry no created_time in silver, so take the
                -- created_date partitions of the affected records from platinum itself
                SET checkpoint_date = ARRAY(
                    SELECT DISTINCT created_date
                    FROM ${ctx.self()}
                    WHERE mg_id IN (SELECT mg_id FROM new_records)
                );
            END IF;

            DELETE FROM ${ctx.self()}
            WHERE
                created_date IN UNNEST(checkpoint_date)
                AND mg_id IN (SELECT mg_id FROM new_records)
            ;
        ELSE
            SET Ingest_checkpoint = TIMESTAMP("2099-01-01T00:00:00");
        END IF;`;
}

function createIncremental_query({
  config,
  ctx,
  has_src_created_date = false,
  ignore_query = ``,
}) {
  const silver = `${config.source_schema}.${config.tableName}`;
  const incremental = ctx.incremental();
  const order = latestOrder(config);

  return `
    WITH over_tbl AS (
        -- key + action of the latest version of each record, in ONE aggregation
        SELECT
            mg_id,
            ARRAY_AGG(
                STRUCT(key, action)
                ORDER BY ${order}
                LIMIT 1
            )[OFFSET(0)] AS latest
        FROM ${silver}
        WHERE ${incremental ? `${INGEST_WINDOW}
        AND mg_id IN (SELECT mg_id FROM new_records)` : `1=1`}
        ${ignore_query}
        GROUP BY mg_id
    )
    SELECT
        * ${has_src_created_date ? `EXCEPT (created_date)` : ``},
        ${createdDateExpr(config)} AS created_date,
        CURRENT_DATETIME() AS platinum_refresh
    FROM ${silver}
    WHERE key IN (SELECT latest.key FROM over_tbl WHERE latest.action != 'd')
    ${incremental ? `AND ${INGEST_WINDOW}` : ``}
    ${ignore_query}

    -- Same key can appear more than once (manual import): keep one row per mg_id
    QUALIFY ROW_NUMBER() OVER (PARTITION BY mg_id ORDER BY ${order}) = 1
    `;
}

function createIncremental({
  config, // read index
  tags,
  assertions = {},
  has_src_created_date = false,
  disabled = false,
  ingestCutOffInterval = ``,
  ignore_deletion = false,
  ignore_query = ``,
}) {
  if (ignore_deletion && !ignore_query) {
    ignore_query = DEFAULT_IGNORE_DELETION_QUERY;
  }

  return publish(config.tableName, {
    type: config.type,
    description: config.description,
    schema: config.target_schema,
    tags,
    assertions,
    disabled,
    protected: config.is_protected,
    bigquery: config.bigquery,
  })
    .preOps((ctx) =>
      createIncremental_preOps({ config, ctx, ingestCutOffInterval, ignore_query }),
    )
    .query((ctx) =>
      createIncremental_query({ config, ctx, has_src_created_date, ignore_query }),
    );
}

module.exports = { createIncremental };
