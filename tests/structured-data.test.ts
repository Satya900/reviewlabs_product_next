import { test } from "node:test";
import assert from "node:assert/strict";
import { founderJsonLd, productJsonLd, siteJsonLd, softwareJsonLd } from "../src/lib/structured-data.ts";

test("the software schema lists every plan, monthly and yearly, in dollars", () => {
  const data = JSON.parse(softwareJsonLd());
  assert.equal(data["@type"], "SoftwareApplication");
  type Offer = { price: string; priceCurrency: string; priceSpecification: { billingDuration: string } };
  const prices = data.offers.map((o: Offer) => `${o.priceCurrency} ${o.price} ${o.priceSpecification.billingDuration}`);
  assert.deepEqual(prices, ["USD 9.00 P1M", "USD 90.00 P1Y", "USD 29.00 P1M", "USD 290.00 P1Y"]);
  assert.deepEqual(data.publisher, { "@id": "https://reviewlabs.space/#organization" });
});

test("the About page points at the same organisation instead of renaming it", () => {
  const graph = JSON.parse(founderJsonLd())["@graph"];
  const person = graph.find((n: { "@type": string }) => n["@type"] === "Person");
  const org = graph.find((n: { "@type": string }) => n["@type"] === "Organization");
  assert.deepEqual(person.worksFor, { "@id": org["@id"] });
  assert.equal(org.name, "Reviewlabs");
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
