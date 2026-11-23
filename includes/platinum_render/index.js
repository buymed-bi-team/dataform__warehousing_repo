const { createIncremental } = require("./create_incremental.js");
const { assertUnique } = require("./assert_unique.js");
const {
  createMismatchAssertionView,
} = require("./create_mismatch_assertion_view.js");
const { assertMismatch } = require("./assert_mismatch.js");

/** Push `dep` into `deps` unless an entry with the same schema + name is already there. */
function addDependency(deps, dep) {
  if (!deps.some((d) => d.schema === dep.schema && d.name === dep.name)) {
    deps.push(dep);
  }
  return deps;
}

class PlatinumModel {
  constructor(
    tableName,
    {
      target_schema = ``,
      source_schema = ``,
      description = ``,
      is_protected = false,
      bigquery = {},
      customAssertionsSchema = ``,
      prefixCustomAssertionsName = ``,
      has_lastUpdatedTime = true,
      has_createdTime = true,
      type = "incremental",
    } = {},
  ) {
    const targetSchema = target_schema || dataform.projectConfig.defaultSchema;

    this.config = {
      tableName,
      target_schema: targetSchema,
      source_schema: source_schema || source.silver,
      description,
      is_protected,
      bigquery,
      customAssertionsSchema:
        customAssertionsSchema || dataform.projectConfig.assertionSchema,
      prefixCustomAssertionsName:
        prefixCustomAssertionsName || `${targetSchema}__`,
      createdTime: has_createdTime
        ? "created_time"
        : "silver_buymed_vn.MONGOID_TIMESTAMP(mg_id)",
      lastUpdatedTime: has_lastUpdatedTime
        ? "last_updated_time"
        : "CURRENT_TIMESTAMP()",
      type,
    };
    this.dependencies = {};
  }

  /** Default assertion name: `<prefix><tableName>__<suffix>`. */
  _name(suffix) {
    return `${this.config.prefixCustomAssertionsName}${this.config.tableName}__${suffix}`;
  }

  /**
   * Config for one assertion call. A per-call `customAssertionsSchema` applies to
   * that call only and does not leak into this.config / later calls.
   */
  _assertionConfig(customAssertionsSchema) {
    return {
      ...this.config,
      customAssertionsSchema:
        customAssertionsSchema || this.config.customAssertionsSchema,
    };
  }

  createIncremental(
    tags,
    {
      has_src_created_date = false,
      assertions = {},
      ingestCutOffInterval = ``,
      disabled = false,
      ignore_deletion = false,
      ignore_query = ``,
    } = {},
  ) {
    createIncremental({
      config: this.config,
      tags,
      has_src_created_date,
      assertions,
      ingestCutOffInterval,
      disabled,
      ignore_deletion,
      ignore_query,
    });
    this.config.has_src_created_date = has_src_created_date;
  }

  /*
    Limitation if Platinum layer was view of union of platinum__stg and silver
     - The view Platinum layer can be created later
     - But we cannot know if the logical model is exists or not in Dataform
     - So we must add it to dependencies manual from definitions
  */
  assertUnique(
    tags,
    {
      assertionName = ``,
      customAssertionsSchema = ``,
      bigquery = {},
      disabled = false,
      dependencies = [],
      intervalCheckpoint = ``, // e.g. `INTERVAL 1 MONTH` (mkp_order_item)
      maxRetry = 2,
    } = {},
  ) {
    const config = this._assertionConfig(customAssertionsSchema);
    const name = assertionName || this._name("assert_unique");

    assertUnique({
      config,
      tags,
      assertionName: name,
      bigquery,
      dependencies: [...dependencies],
      intervalCheckpoint,
      disabled,
      maxRetry,
    });
    this.dependencies.assertUnique = {
      schema: config.customAssertionsSchema,
      name,
    };
  }

  createMismatchAssertionView(
    tags,
    {
      assertionName = ``,
      customAssertionsSchema = ``,
      bigquery = {},
      disabled = false,
      dependencies = [],
      intervalCheckpoint = `interval 2 DAY`,
    } = {},
  ) {
    const config = this._assertionConfig(customAssertionsSchema);
    const name = assertionName || this._name("assert_mismatch_view");

    createMismatchAssertionView({
      config,
      tags,
      assertionName: name,
      bigquery,
      disabled,
      dependencies: [...dependencies],
      intervalCheckpoint,
    });
    this.dependencies.createMismatchAssertionView = {
      schema: config.customAssertionsSchema,
      name,
    };
  }

  assertMismatch(
    tags,
    {
      assertionName = ``,
      dependencyViewName = ``,
      customAssertionsSchema = ``,
      bigquery = {},
      disabled = false,
      dependencies = [],
      maxRetry = 2,
    } = {},
  ) {
    const config = this._assertionConfig(customAssertionsSchema);
    const name = assertionName || this._name("assert_mismatch_operations");
    const viewName = dependencyViewName || this._name("assert_mismatch_view");

    // Always depend on the mismatch view; also on assertUnique when it was declared.
    // Copy first so the caller's array is never mutated.
    const deps = addDependency([...dependencies], {
      schema: config.customAssertionsSchema,
      name: viewName,
    });
    if (this.dependencies.assertUnique) {
      addDependency(deps, { ...this.dependencies.assertUnique });
    }

    assertMismatch({
      config,
      tags,
      assertionName: name,
      dependencyViewName: viewName,
      disabled,
      dependencies: deps,
      bigquery,
      maxRetry,
    });
    this.dependencies.assertMismatch = {
      schema: config.customAssertionsSchema,
      name,
    };
  }
}

module.exports = { PlatinumModel };
