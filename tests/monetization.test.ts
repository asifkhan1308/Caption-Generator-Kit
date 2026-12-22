import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "csp-money-"));
const { assertCanTranscribe, freeMode, resolveEntitlement } = await import("../server/plans");
const { adsConfig, adsenseHeadTags, adsTxt, supportConfig } = await import("../server/monetization");

const req = (ip: string) => ({ header: (_: string) => undefined, ip, socket: {} }) as any;

function withEnv(env: Record<string, string | undefined>, fn: () => void) {
  const old: Record<string, string | undefined> = {};
  for (const k of Object.keys(env)) {
    old[k] = process.env[k];
    if (env[k] === undefined) delete process.env[k];
    else process.env[k] = env[k];
  }
  try {
    fn();
  } finally {
    for (const k of Object.keys(old)) {
      if (old[k] === undefined) delete process.env[k];
      else process.env[k] = old[k];
    }
  }
}

test("free mode is on by default and unlocks every feature without a watermark", () => {
  withEnv({ FREE_MODE: undefined }, () => {
    assert.equal(freeMode(), true);
    const ent = resolveEntitlement(req("10.0.0.1"));
    assert.equal(ent.plan.everythingFree, true);
    assert.equal(ent.plan.watermark, false);
    assert.equal(ent.plan.afterEffectsExport, true);
    assert.equal(ent.plan.translation, true);
    assert.equal(ent.plan.priceLabel, "$0");
    // a 10-minute clip with translation is allowed
    assert.doesNotThrow(() => assertCanTranscribe(ent, 600, { translating: true }));
  });
});

test("free mode still has a monthly fair-use limit per visitor", () => {
  withEnv({ FREE_MODE: "true", FREE_MODE_MONTHLY_MINUTES: "1" }, () => {
    const ent = resolveEntitlement(req("10.0.0.2"));
    assert.throws(() => assertCanTranscribe(ent, 90, { translating: false }), /fair-use limit of 1 minutes/);
  });
});

test("FREE_MODE=false brings back the Free/Pro plans", () => {
  withEnv({ FREE_MODE: "false" }, () => {
    assert.equal(freeMode(), false);
    const ent = resolveEntitlement(req("10.0.0.3"));
    assert.equal(ent.plan.id, "free");
    assert.equal(ent.plan.watermark, true);
    assert.equal(ent.plan.afterEffectsExport, false);
  });
});

test("ad settings are validated", () => {
  withEnv(
    {
      ADSENSE_CLIENT: "ca-pub-1234567890123456",
      ADSENSE_SLOT_BANNER: "987654321",
      ADSENSE_SLOT_SIDEBAR: "12ab34",
      SPONSOR_IMAGE_URL: "javascript:alert(1)",
      SPONSOR_LINK_URL: "https://example.com",
    },
    () => {
      const a = adsConfig();
      assert.equal(a.adsenseClient, "ca-pub-1234567890123456");
      assert.equal(a.slots.banner, "987654321");
      assert.equal(a.slots.sidebar, "1234");
      assert.equal(a.sponsor, null, "non-http sponsor image rejected");
      assert.equal(adsTxt(), "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
    }
  );
  withEnv({ ADSENSE_CLIENT: "pub-oops\"><script>", SPONSOR_IMAGE_URL: "https://cdn.example.com/a.png", SPONSOR_LINK_URL: "https://example.com" }, () => {
    assert.equal(adsConfig().adsenseClient, "");
    assert.equal(adsTxt(), null);
    assert.deepEqual(adsConfig().sponsor, { image: "https://cdn.example.com/a.png", link: "https://example.com", label: "Sponsor" });
  });
});

test("the support QR is found in public/ and the message mentions it's free", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "csp-public-"));
  withEnv({ SUPPORT_QR_URL: undefined, SUPPORT_UPI_ID: "dev@upi", SUPPORT_LINK_URL: "ftp://nope" }, () => {
    assert.equal(supportConfig([dir]).qrUrl, "");
    fs.writeFileSync(path.join(dir, "support-qr.jpg"), "x");
    const s = supportConfig([dir]);
    assert.equal(s.qrUrl, "/support-qr.jpg");
    assert.equal(s.upiId, "dev@upi");
    assert.equal(s.link, "", "only http(s) links");
    assert.match(s.message, /free/i);
  });
  withEnv({ SUPPORT_QR_URL: "https://cdn.example.com/qr.png" }, () => {
    assert.equal(supportConfig([dir]).qrUrl, "https://cdn.example.com/qr.png");
  });
});

test("the developer's AdSense id is the default, with ads.txt and head tags", () => {
  withEnv({ ADSENSE_CLIENT: undefined }, () => {
    assert.equal(adsConfig().adsenseClient, "ca-pub-1961648443244773");
    assert.equal(adsTxt(), "google.com, pub-1961648443244773, DIRECT, f08c47fec0942fa0\n");
    const head = adsenseHeadTags();
    assert.match(head, /<meta name="google-adsense-account" content="ca-pub-1961648443244773">/);
    assert.match(head, /adsbygoogle\.js\?client=ca-pub-1961648443244773"/);
  });
  withEnv({ ADSENSE_CLIENT: "" }, () => {
    assert.equal(adsConfig().adsenseClient, "");
    assert.equal(adsenseHeadTags(), "");
  });
});

test("international support links accept usernames or URLs", async () => {
  const { supportLinks } = await import("../server/monetization");
  const keys = ["SUPPORT_PAYPAL", "SUPPORT_KOFI", "SUPPORT_BMC", "SUPPORT_LINK_URL", "SUPPORT_LINK_LABEL"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    for (const k of keys) delete process.env[k];
    assert.deepEqual(supportLinks(), []);
    process.env.SUPPORT_PAYPAL = "paypal.me/asif";
    process.env.SUPPORT_KOFI = "asif";
    process.env.SUPPORT_BMC = "https://buymeacoffee.com/asif";
    process.env.SUPPORT_LINK_URL = "javascript:alert(1)";
    assert.deepEqual(JSON.parse(JSON.stringify(supportLinks())), [
      { label: "PayPal", url: "https://paypal.me/asif" },
      { label: "Ko-fi", url: "https://ko-fi.com/asif" },
      { label: "Buy me a coffee", url: "https://buymeacoffee.com/asif" },
    ]);
    process.env.SUPPORT_KOFI = "bad user/name";
    assert.equal(supportLinks().some((l) => l.label === "Ko-fi"), false);
  } finally {
    for (const k of keys) saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]);
  }
});
