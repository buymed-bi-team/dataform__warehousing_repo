
const model = new main.PlatinumModel(
    "accounting_prd_invoice_log_hilo_factory_tayau_e_client",
    {
        target_schema : "platinum_buymed_vn__stg", // Use for document
        // customAssertionsSchema : `dataform_playground_assertions`,
        // source_schema = source.silver,
        // description = ``,
        disabled: true,
        has_lastUpdatedTime : false,
        has_createdTime : true,
        bigquery: {
            partitionBy: "created_date"
        }
    }
);
model.createIncremental(
    ["platinum_0h00","platinum_12h00", "platinum_staging", "accounting_prd_invoice_log"],
    {
        disabled: true,
        has_src_created_date : false,
        ingestCutOffInterval : "INTERVAL 1 MONTH"
    }
);
model.assertUnique(
    ["platinum_0h00","platinum_12h00", "platinum_unique_assertion", "accounting_prd_invoice_log"],
    {
        disabled: true,
        intervalCheckpoint : `INTERVAL 1 YEAR`,
        maxRetry: 2
    }
)
model.createMismatchAssertionView(
    ["platinum_staging_assertion_view", "accounting_prd_invoice_log"],
    {
        disabled: true,
        intervalCheckpoint: `INTERVAL 2 DAY`,
        maxRetry: 2,
        dependencies : [{schema:"platinum_buymed_vn",name:"accounting_prd_invoice_log_hilo_factory_tayau_e_client"}]
    }
)
model.assertMismatch(
    ["platinum_0h00","platinum_12h00", "platinum_staging_assertion", "accounting_prd_invoice_log"],
    {
        disabled: true,
        intervalCheckpoint: `INTERVAL 2 DAY`,
        maxRetry: 2,
        
    }
)