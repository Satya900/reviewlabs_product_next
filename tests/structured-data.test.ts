import { test } from "node:test";
import assert from "node:assert/strict";
import { productJsonLd, siteJsonLd, softwareJsonLd } from "../src/lib/structured-data.ts";

test("the software schema lists the monthly plans in dollars and rupees", () => {
  const data = JSON.parse(softwareJsonLd());
  assert.equal(data["@type"], "SoftwareApplication");
  const prices = data.offers.map((o: { price: string; priceCurrency: string }) => `${o.priceCurrency} ${o.price}`);
  assert.deepEqual(prices, ["USD 9.00", "USD 29.00", "INR 799.00", "INR 1999.00"]);
});

test("the site schema names the organisation behind Reviewlabs", () => {
  const org = JSON.parse(siteJsonLd())["@graph"].find((n: { "@type": string }) => n["@type"] === "Organization");
  assert.equal(org.name, "Reviewlabs");
  assert.equal(org.legalName, "Veyrn Labs");
});

test("product schema can't break out of its script tag", () => {
  const out = productJsonLd({ title: "</script><b>x", description: "", url: "https://reviewlabs.space/p/x", amountPaise: 1250, currency: "USD", seller: "A" });
  assert.ok(!out.includes("</script>"));
  const data = JSON.parse(out);
  assert.equal(data.name, "</script><b>x");
  assert.equal(data.offers.price, "12.50");
  assert.equal(data.description, undefined);
});
