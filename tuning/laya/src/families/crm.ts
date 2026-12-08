import { col, type Family, group, val } from "./types";

/** Sales pipeline. All invented. */
export const crm: Family = {
  name: "crm",
  heldOut: false,
  rowNoun: "opportunity",
  entities: ["customer", "seller", "partner"],
  pool: [
    col("opp_number", "Opportunity number", "string", ["opp", "deal id", "opp #"], "The pipeline's own number for the opportunity."),
    col("customer_name", "Customer name", "string", ["client", "buyer"], "The organisation that would buy.", { entity: "customer" }),
    col("seller_name", "Seller", "string", ["closer", "sales lead"], "The salesperson working it.", { entity: "seller" }),
    col("partner_name", "Partner", "string", ["reseller", "channel partner"], "The reseller involved, if any.", { entity: "partner" }),
    col("stage", "Stage", "enum", ["pipeline stage", "phase"], "Where the opportunity is in the sales process.", {
      enumValues: [
        val("Prospecting"),
        val("Qualified", "vetted"),
        val("Proposal", "quoted"),
        val("Negotiation", "haggling"),
        val("Closed won", "won"),
        val("Closed lost", "lost"),
      ],
      valueGroups: [
        group("Open pipeline", ["Prospecting", "Qualified", "Proposal", "Negotiation"], "still open"),
        group("Finished", ["Closed won", "Closed lost"]),
      ],
    }),
    col("deal_size", "Deal size", "currency", ["contract size", "tcv"], "The full contract price."),
    col("annual_recurring", "Annual recurring revenue", "currency", ["arr", "yearly run rate"], "What the deal adds per year."),
    col("discount_pct", "Discount", "percent", ["price cut", "disc"], "Share taken off list price, as a fraction."),
    col("win_probability", "Win probability", "percent", ["close odds", "likelihood"], "Seller's estimate that it closes, as a fraction."),
    col("created_on", "Created date", "date", ["creation date", "opened on"], "The day the opportunity was created."),
    col("expected_close", "Expected close date", "date", ["target close", "forecast date"], "The day it is expected to close."),
    col("last_touch", "Last activity", "datetime", ["last touch", "latest contact"], "When someone last worked it."),
    col("next_step_due", "Next step due", "date", ["follow-up date", "next action date"], "When the next step is due."),
    col("lead_source", "Lead source", "enum", ["origin", "how found"], "Where the lead came from.", {
      enumValues: [
        val("Webinar"),
        val("Referral", "word of mouth"),
        val("Outbound", "cold call"),
        val("Trade show", "expo"),
        val("Inbound web", "website form"),
      ],
      valueGroups: [group("Marketing led", ["Webinar", "Trade show", "Inbound web"], "marketing")],
    }),
    col("industry", "Industry", "enum", ["vertical", "sector"], "The customer's line of business.", {
      enumValues: [
        val("Healthcare", "medical"),
        val("Manufacturing", "factory"),
        val("Education", "schools"),
        val("Media"),
        val("Utilities"),
        val("Hospitality", "hotels"),
      ],
    }),
    col("territory", "Territory", "enum", ["sales region", "patch"], "The sales region it belongs to.", {
      enumValues: [val("Americas"), val("EMEA", "europe middle east africa"), val("APAC", "asia pacific")],
    }),
    col("segment", "Segment", "enum", ["customer tier", "size band"], "How big the customer is.", {
      enumValues: [val("Startup", "early stage"), val("Mid-market", "midsize business"), val("Enterprise", "large account")],
    }),
    col("product_line", "Product line", "enum", ["offering", "sku family"], "What is being sold.", {
      enumValues: [
        val("Core platform"),
        val("Analytics add-on", "analytics module"),
        val("Support plan", "care plan"),
        val("Training pack", "onboarding course"),
      ],
    }),
    col("forecast_bucket", "Forecast bucket", "enum", ["forecast call", "commit level"], "How finance counts it.", {
      enumValues: [val("Commit", "locked in"), val("Best case", "upside"), val("Pipeline"), val("Omitted", "left out")],
      valueGroups: [group("Likely", ["Commit", "Best case"], "probable")],
    }),
    col("seats", "Seats", "number", ["licenses", "user slots"], "How many users the deal covers."),
    col("contract_term_months", "Contract term", "number", ["term length", "months committed"], "Length of the contract in months."),
    col("days_in_stage", "Days in stage", "number", ["stage age", "dwell time"], "Days since it entered its stage."),
    col("activities_logged", "Activities logged", "number", ["touches", "interactions"], "Calls and meetings logged against it."),
    col("quote_sent_at", "Quote sent at", "datetime", ["proposal sent", "quote time"], "When the quote went out."),
    col("is_renewal", "Renewal", "boolean", ["repeat deal", "re-up"], "True when it renews an existing contract."),
    col("has_rival", "Competitor involved", "boolean", ["rival present", "contested"], "True when a competitor is bidding."),
    col(
      "legal_review",
      "Legal review needed",
      "boolean",
      ["needs counsel", "redlines pending"],
      "True when the contract needs legal review.",
    ),
    col("loss_reason", "Loss reason", "string", ["why lost", "closed-lost note"], "Free text on why a deal was lost."),
    col("next_step", "Next step", "string", ["action item", "planned action"], "Free text on what happens next."),
    col("contact_email", "Contact email", "string", ["email address", "mailbox"], "The buyer's email.", { restricted: true }),
    col("contact_phone", "Contact phone", "string", ["phone number", "mobile"], "The buyer's phone number.", { restricted: true }),
    col("internal_notes", "Internal notes", "string", ["private notes", "scratchpad"], "Notes not for sharing.", { restricted: true }),
    col("commission_pct", "Commission", "percent", ["payout share", "comp share"], "The seller's cut, as a fraction.", {
      restricted: true,
    }),
  ],
};
