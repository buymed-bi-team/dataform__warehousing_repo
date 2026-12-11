
const model = new main.PlatinumModel(
    "marketplace_prd_order_v2_invoice_item",
    {
        target_schema : "platinum_buymed_vn__stg",
        has_lastUpdatedTime : true,
        has_createdTime : true,
        bigquery: {
            partitionBy: "created_date"
        },
        disabled: true
    }
);

model.createIncremental(
    ["platinum_0h00","platinum_12h00", "platinum_staging", "circa-online_prd_consumer"],
    {
        disabled: true,
        has_src_created_date : false,
        ingestCutOffInterval : "INTERVAL 1 MONTH"
    }
);

model.assertUnique(
    ["platinum_0h00","platinum_12h00", "platinum_unique_assertion", "circa-online_prd_consumer"],
    {
        disabled: true,
        intervalCheckpoint : `INTERVAL 1 YEAR`,
        maxRetry: 2
    }
);

model.createMismatchAssertionView(
    ["platinum_staging_assertion_view", "circa-online_prd_consumer"],
    {
        disabled: true,
        intervalCheckpoint: `INTERVAL 2 DAY`,
        maxRetry: 2,
        dependencies : [
            {schema:"platinum_buymed_vn", name:"marketplace_prd_order_v2_invoice_item"}
        ]
    }
);

model.assertMismatch(
    ["platinum_0h00","platinum_12h00", "platinum_staging_assertion", "circa-online_prd_consumer"],
    {
        disabled: true,
        intervalCheckpoint: `INTERVAL 2 DAY`,
        maxRetry: 2
    }
);