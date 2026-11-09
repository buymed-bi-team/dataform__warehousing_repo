
const model = new main.PlatinumModel(
    "innovation_prd_cart_optimization_optimizations",
    {
        target_schema : "platinum_buymed_vn__stg", // Use for document
        // customAssertionsSchema : `dataform_playground_assertions`,
        // source_schema = source.silver,
        // description = ``,

        has_lastUpdatedTime : false,
        has_createdTime : false,
        bigquery: {
            partitionBy: "created_date",
        }
    }
);
model.createIncremental(
    ["platinum_0h00", "platinum_12h00", "platinum_staging", "innovation_prd_cart_optimization"],
    {
        has_src_created_date : false,
        ingestCutOffInterval : "INTERVAL 1 MONTH"
    }
);
