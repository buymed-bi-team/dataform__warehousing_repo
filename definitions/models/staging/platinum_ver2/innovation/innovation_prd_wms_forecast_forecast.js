
const model = new main.PlatinumModel(
    "innovation_prd_wms_forecast_forecast",
    {
        target_schema : "platinum_buymed_vn", // Use for document
        // customAssertionsSchema : `dataform_playground_assertions`,
        // source_schema = source.silver,
        // description = ``,

        has_lastUpdatedTime : false,
        has_createdTime : false,
        bigquery: {
            partitionBy: "created_date",
            clusterBy: ["sku", "wh"],

        }
    }
);
model.createIncremental(
    ["7h00", "innovation_prd_wms_forecast"],
    {
        has_src_created_date : false,
        ingestCutOffInterval : "INTERVAL 1 MONTH"
    }
);
