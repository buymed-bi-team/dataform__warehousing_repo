
const model = new main.PlatinumModel(
    "marketplace_prd_order_v2_customer_catalog_import_result",
    {
        target_schema : "platinum_buymed_vn",
        type: "view",
        has_lastUpdatedTime : true,
        has_createdTime : true,
    }
);
model.createIncremental(
    ["marketplace_prd_order-v2"],
    {
        has_src_created_date : false,
        ingestCutOffInterval : "INTERVAL 1 MONTH"
    }
);
