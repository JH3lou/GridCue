import { col, type Family, group, val } from "./types";

/** Freight shipments. All invented. */
export const logistics: Family = {
  name: "logistics",
  heldOut: false,
  rowNoun: "shipment",
  entities: ["shipper", "consignee", "carrier"],
  pool: [
    col("shipment_number", "Shipment number", "string", ["waybill", "tracking no"], "The carrier's number for the shipment."),
    col("shipper_name", "Shipper", "string", ["sender", "consignor"], "Who sends the goods.", { entity: "shipper" }),
    col("consignee_name", "Consignee", "string", ["recipient", "receiver"], "Who receives the goods.", { entity: "consignee" }),
    col("carrier_name", "Carrier", "string", ["hauler", "trucking line"], "Who moves the goods.", { entity: "carrier" }),
    col("origin_hub", "Origin hub", "enum", ["departure point", "from hub"], "Where the shipment starts.", {
      enumValues: [val("Alder Port", "alder"), val("Birch Yard"), val("Cedar Hub"), val("Dunmore Terminal")],
    }),
    col("destination_hub", "Destination hub", "enum", ["arrival point", "to hub"], "Where the shipment ends.", {
      enumValues: [val("Ember Port", "ember"), val("Fallow Yard"), val("Garnet Hub"), val("Hollis Terminal")],
    }),
    col("transport_mode", "Transport mode", "enum", ["freight mode", "how moved"], "How the goods travel.", {
      enumValues: [val("Road", "truck"), val("Rail", "train"), val("Air", "plane"), val("Sea", "ship")],
      valueGroups: [group("Ground", ["Road", "Rail"], "overland")],
    }),
    col("service_level", "Service level", "enum", ["speed tier", "delivery class"], "How fast it must arrive.", {
      enumValues: [val("Economy", "slow"), val("Standard"), val("Express", "fast"), val("Overnight", "next day")],
      valueGroups: [group("Rush", ["Express", "Overnight"], "urgent")],
    }),
    col("shipment_state", "Shipment state", "enum", ["progress", "tracking status"], "Where the shipment is now.", {
      enumValues: [
        val("Pending pickup", "waiting"),
        val("In transit", "moving"),
        val("At customs", "border"),
        val("Delivered", "dropped off"),
        val("Returned", "sent back"),
        val("Held", "on hold"),
      ],
      valueGroups: [group("On the way", ["In transit", "At customs"], "underway"), group("Finished", ["Delivered", "Returned"], "done")],
    }),
    col("weight_kg", "Weight", "number", ["mass", "kilos"], "Gross weight in kilograms."),
    col("volume_m3", "Volume", "number", ["cubic size", "cbm"], "Cubic metres the load takes up."),
    col("pallet_load", "Pallets", "number", ["skids", "pallet load"], "How many pallets."),
    col("freight_cost", "Freight cost", "currency", ["haulage charge", "shipping bill"], "What the carrier charges."),
    col("insured_amount", "Insured amount", "currency", ["cover limit", "declared worth"], "The cover taken out on the goods."),
    col("fuel_surcharge", "Fuel surcharge", "percent", ["fuel levy", "bunker add-on"], "Fuel add-on as a fraction of freight cost."),
    col(
      "damage_share",
      "Damage claim share",
      "percent",
      ["breakage share", "loss ratio"],
      "Share of the load claimed damaged, as a fraction.",
    ),
    col("pickup_date", "Pickup date", "date", ["collection date", "ready date"], "The day the goods are collected."),
    col("promised_date", "Promised delivery", "date", ["eta promise", "due day"], "The day delivery was promised."),
    col("delivered_at", "Unload time", "datetime", ["drop-off time", "arrival stamp"], "When it arrived."),
    col("last_scan", "Last scan", "datetime", ["latest checkpoint", "tracking ping"], "The latest checkpoint scan."),
    col("transit_days", "Transit days", "number", ["days en route", "trip length"], "Days between pickup and arrival."),
    col("delay_hours", "Delay hours", "number", ["hours late", "slippage"], "Hours past the promise."),
    col("stop_count", "Stop count", "number", ["drop points", "legs"], "Stops on the way."),
    col("customs_hold", "Customs hold", "boolean", ["customs stop", "inspection flag"], "True when customs is holding it."),
    col("hazardous", "Hazardous goods", "boolean", ["dangerous cargo", "hazmat"], "True when the load is hazardous."),
    col("cold_chain", "Temperature controlled", "boolean", ["cold chain", "reefer"], "True when it must stay cold."),
    col("needs_signature", "Signature required", "boolean", ["needs sign-off", "proof of delivery"], "True when the recipient must sign."),
    col("container_id", "Container ID", "string", ["box number", "iso code"], "The container's marking."),
    col("commodity", "Commodity", "string", ["goods description", "cargo"], "What is being shipped."),
    col("route_code", "Route code", "string", ["lane id", "corridor"], "The lane the shipment uses."),
    col("driver_licence", "Driver licence", "string", ["licence number", "driving permit"], "The driver's licence number.", {
      restricted: true,
    }),
    col("consignee_phone", "Consignee phone", "string", ["recipient phone", "delivery contact"], "The recipient's phone number.", {
      restricted: true,
    }),
    col("customs_worth", "Declared customs worth", "currency", ["tariff basis", "duty basis"], "What the shipper declared to customs.", {
      restricted: true,
    }),
    col("site_passcode", "Gate passcode", "string", ["door code", "access code"], "The code to the receiving site's gate.", {
      restricted: true,
    }),
  ],
};
