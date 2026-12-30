import { col, type Family, group, val } from "./types";

/** Metered supply points. All invented. Held out: only the sealed-split code paths may draw from it. */
export const energy: Family = {
  name: "energy",
  heldOut: true,
  rowNoun: "meter",
  entities: ["site", "installer"],
  pool: [
    col("meter_number", "Meter number", "string", ["meter id", "device serial"], "The meter's serial number."),
    col("site_name", "Site", "string", ["premises", "location"], "Where the meter is.", { entity: "site" }),
    col("installer_name", "Installer", "string", ["fitter", "works crew"], "Who installed it.", { entity: "installer" }),
    col("tariff", "Tariff", "enum", ["pricing plan", "billing scheme"], "The price plan it is billed on.", {
      enumValues: [
        val("Flat", "fixed price"),
        val("Time of use", "peak pricing"),
        val("Green saver", "eco plan"),
        val("Demand", "capacity pricing"),
      ],
      valueGroups: [group("Variable", ["Time of use", "Demand"], "changing price")],
    }),
    col("supply_kind", "Supply kind", "enum", ["resource", "service line"], "What it measures.", {
      enumValues: [val("Electric", "power"), val("Gas"), val("Water"), val("Solar export", "panel output")],
    }),
    col("grid_zone", "Grid zone", "enum", ["network area", "distribution zone"], "The part of the network it sits on.", {
      enumValues: [val("Coastal", "seaside"), val("Highland", "uplands"), val("Metro", "city"), val("Rural", "countryside")],
      valueGroups: [group("Dense", ["Metro", "Coastal"], "busy areas")],
    }),
    col("meter_model", "Meter model", "enum", ["hardware model", "device family"], "The hardware generation.", {
      enumValues: [
        val("Smart v2", "second generation"),
        val("Smart v3", "third generation"),
        val("Legacy dial", "old dial"),
        val("Pulse", "pulse counter"),
      ],
      valueGroups: [group("Connected", ["Smart v2", "Smart v3"], "remote read")],
    }),
    col("customer_class", "Customer class", "enum", ["user class", "consumer group"], "The kind of user on the meter.", {
      enumValues: [val("Residential", "homes"), val("Commercial", "shops"), val("Industrial", "plants"), val("Municipal", "council")],
      valueGroups: [group("Business", ["Commercial", "Industrial"], "non-domestic")],
    }),
    col("alert_state", "Alert state", "enum", ["health", "signal state"], "How the meter is doing.", {
      enumValues: [val("Normal", "healthy"), val("Warning", "caution"), val("Fault", "broken"), val("Offline", "silent")],
    }),
    col("usage_kwh", "Usage", "number", ["consumption", "energy drawn"], "Energy used this period, in kilowatt-hours."),
    col("peak_demand_kw", "Peak load", "number", ["max load", "highest draw"], "Highest load this period, in kilowatts."),
    col("outage_minutes", "Outage minutes", "number", ["downtime", "blackout time"], "Minutes without supply this period."),
    col("voltage", "Voltage", "number", ["volts", "line potential"], "Last measured voltage."),
    col("power_factor", "Reactive ratio", "percent", ["pf", "efficiency ratio"], "Power factor, as a fraction."),
    col("monthly_bill", "Monthly bill", "currency", ["invoice", "statement charge"], "The latest bill."),
    col("overdue_charges", "Overdue charges", "currency", ["unpaid", "past due"], "What is owed past its due date."),
    col("security_deposit", "Security deposit", "currency", ["bond", "held funds"], "The deposit held."),
    col("renewable_share", "Renewable share", "percent", ["green mix", "clean portion"], "Share of supply from renewables, as a fraction."),
    col("line_loss", "Line loss", "percent", ["leakage", "distribution waste"], "Share lost on the way, as a fraction."),
    col("installed_on", "Install date", "date", ["fitted on", "commissioned"], "The day it was installed."),
    col("last_reading_date", "Last reading date", "date", ["recent read", "latest meter read"], "The day of the latest reading."),
    col("calibration_due", "Calibration due", "date", ["recalibration date", "check by"], "When it must be recalibrated."),
    col("last_heartbeat", "Last heartbeat", "datetime", ["last signal", "latest ping"], "When it last reported."),
    col("fault_logged_at", "Error logged at", "datetime", ["error stamp", "issue time"], "When its latest fault was logged."),
    col("net_metering", "Net metering", "boolean", ["export credit", "feeds grid"], "True when it credits exported power."),
    col("prepaid", "Prepaid", "boolean", ["pay as you go", "top-up billing"], "True when it is on prepaid billing."),
    col("tamper_alarm", "Tamper alarm", "boolean", ["interference flag", "seal tampered"], "True when the tamper alarm is on."),
    col("paperless", "Paperless billing", "boolean", ["e-invoice", "no post"], "True when bills go by email."),
    col("feeder_id", "Feeder", "string", ["circuit", "supply line"], "The feeder it hangs off."),
    col("firmware", "Firmware version", "string", ["build tag", "code release"], "The firmware running on it."),
    col("billed_party", "Billed party", "string", ["occupant", "resident"], "Who is billed.", { restricted: true }),
    col("service_address", "Service address", "string", ["premises address", "install address"], "Where it is installed.", {
      restricted: true,
    }),
    col("payment_token", "Payment token", "string", ["billing token", "stored credential"], "The stored payment token.", {
      restricted: true,
    }),
  ],
};
