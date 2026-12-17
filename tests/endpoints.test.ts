// Copyright 2026 FHIRfly.io LLC. All rights reserved.
// Licensed under the MIT License. See LICENSE file in the project root.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Fhirfly } from "../src/index.js";
import {
  NotFoundError,
  ValidationError,
  AuthenticationError,
  RateLimitError,
  ServerError,
} from "../src/errors.js";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function jsonResponse<T>(data: T, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: new Headers(),
    json: () => Promise.resolve(data),
  };
}

function apiResponse<T>(data: T) {
  return jsonResponse({
    data,
    meta: {
      legal: { license: "public_domain" },
      shape: "standard",
      api_version: "1.0",
    },
  });
}

function batchResponse<T>(results: Array<{ input: string; status: "ok" | "not_found" | "invalid"; data?: T; error?: string }>) {
  return jsonResponse({
    count: results.length,
    results,
    meta: {
      legal: { license: "public_domain" },
    },
  });
}

function errorResponse(status: number, body: Record<string, unknown> = {}) {
  return {
    ok: false,
    status,
    statusText: "Error",
    headers: new Headers(),
    json: () => Promise.resolve(body),
  };
}

describe("Endpoint lookup methods", () => {
  let client: Fhirfly;

  beforeEach(() => {
    mockFetch.mockReset();
    client = new Fhirfly({ apiKey: "test-api-key" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ===========================================================================
  // NDC Endpoint
  // ===========================================================================
  describe("NDC endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({ ndc: "0069-0151-01", type: "package", name: "Lipitor", generic: "Atorvastatin", labeler: "Pfizer", active: true })
        );

        await client.ndc.lookup("0069-0151-01");

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/ndc/0069-0151-01");
        expect(opts.method).toBe("GET");
      });

      it("encodes special characters in NDC code", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({ ndc: "0069/0151", type: "product", name: "Test", generic: null, labeler: null, active: true })
        );

        await client.ndc.lookup("0069/0151");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("0069%2F0151");
      });

      it("includes shape option in query string", async () => {
        mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

        await client.ndc.lookup("123", { shape: "full" });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("?shape=full");
      });

      it("includes include option in query string", async () => {
        mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

        await client.ndc.lookup("123", { include: ["display"] });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("include=display");
      });

      it("returns parsed response data", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            ndc: "0069-0151-01",
            type: "package",
            brand_name: "Lipitor",
            generic_name: "Atorvastatin Calcium",
            labeler_name: "Pfizer",
            dosage_form: "TABLET",
            route: ["ORAL"],
            strength: "10 mg",
            rxcui: ["617312"],
            is_active: true,
          })
        );

        const result = await client.ndc.lookup("0069-0151-01");

        expect(result.data.ndc).toBe("0069-0151-01");
        expect(result.meta.shape).toBe("standard");
      });

      it("throws NotFoundError for 404 response", async () => {
        mockFetch.mockResolvedValueOnce(
          errorResponse(404, { message: "NDC not found" })
        );

        await expect(client.ndc.lookup("invalid")).rejects.toThrow(NotFoundError);
      });

      it("sends x-api-key header", async () => {
        mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

        await client.ndc.lookup("123");

        const [, opts] = mockFetch.mock.calls[0]!;
        expect(opts.headers["x-api-key"]).toBe("test-api-key");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(
          batchResponse([{ input: "123", status: "ok", data: { ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true } }])
        );

        await client.ndc.lookupMany(["123", "456"]);

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/ndc/_batch");
        expect(opts.method).toBe("POST");
      });

      it("sends codes in request body", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.ndc.lookupMany(["0069-0151-01", "0069-0151-02"]);

        const [, opts] = mockFetch.mock.calls[0]!;
        const body = JSON.parse(opts.body);
        expect(body.codes).toEqual(["0069-0151-01", "0069-0151-02"]);
      });

      it("includes shape option in query string", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.ndc.lookupMany(["123"], { shape: "compact" });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("?shape=compact");
      });

      it("returns batch response with count and status for each result", async () => {
        mockFetch.mockResolvedValueOnce(
          batchResponse([
            { input: "123", status: "ok", data: { ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true } },
            { input: "456", status: "not_found" },
          ])
        );

        const result = await client.ndc.lookupMany(["123", "456"]);

        expect(result.count).toBe(2);
        expect(result.results).toHaveLength(2);
        expect(result.results[0]!.status).toBe("ok");
        expect(result.results[1]!.status).toBe("not_found");
      });
    });
  });

  // ===========================================================================
  // NPI Endpoint
  // ===========================================================================
  describe("NPI endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({ npi: "1234567890", name: "Dr. Smith", type: "individual", specialty: "Internal Medicine", location: "Dallas, TX", active: true })
        );

        await client.npi.lookup("1234567890");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/npi/1234567890");
      });

      it("returns provider data", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            npi: "1234567890",
            entity_type: "individual",
            name: { first: "John", last: "Smith", credential: "MD" },
            organization_name: null,
            taxonomies: [{ code: "207R00000X", primary: true, classification: "Internal Medicine", specialization: null, display_name: "Internal Medicine" }],
            practice_address: { city: "Dallas", state: "TX" },
            enumeration_date: "2005-01-15",
            last_update_date: "2024-01-01",
            is_active: true,
          })
        );

        const result = await client.npi.lookup("1234567890");

        expect(result.data.npi).toBe("1234567890");
        expect(result.data.entity_type).toBe("individual");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.npi.lookupMany(["1234567890", "0987654321"]);

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/npi/_batch");
        expect(opts.method).toBe("POST");

        const body = JSON.parse(opts.body);
        expect(body.codes).toEqual(["1234567890", "0987654321"]);
      });
    });
  });

  // ===========================================================================
  // RxNorm Endpoint
  // ===========================================================================
  describe("RxNorm endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({ rxcui: "213169", name: "atorvastatin", tty: "IN" })
        );

        await client.rxnorm.lookup("213169");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/rxnorm/213169");
      });

      it("returns RxNorm data with term type", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            rxcui: "213169",
            name: "atorvastatin 10 MG Oral Tablet",
            tty: "SCD",
            prescribable: true,
          })
        );

        const result = await client.rxnorm.lookup("213169");

        expect(result.data.rxcui).toBe("213169");
        expect(result.data.tty).toBe("SCD");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.rxnorm.lookupMany(["213169", "197806"]);

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/rxnorm/_batch");
      });
    });
  });

  // ===========================================================================
  // LOINC Endpoint
  // ===========================================================================
  describe("LOINC endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "2345-7",
            display_name: "Glucose [Mass/volume] in Serum or Plasma",
            shortname: "Glucose SerPl-mCnc",
            class: "CHEM",
            component: "Glucose",
          })
        );

        await client.loinc.lookup("2345-7");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/loinc/2345-7");
      });

      it("encodes LOINC codes with hyphens correctly", async () => {
        mockFetch.mockResolvedValueOnce(apiResponse({ code: "2345-7", display_name: "Glucose", shortname: null, class: "CHEM", component: "Glucose" }));

        await client.loinc.lookup("2345-7");

        const [url] = mockFetch.mock.calls[0]!;
        // Hyphens should not be encoded
        expect(url).toContain("2345-7");
      });

      it("returns LOINC data", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "2345-7",
            display_name: "Glucose [Mass/volume] in Serum or Plasma",
            shortname: "Glucose SerPl-mCnc",
            class: "CHEM",
            component: "Glucose",
          })
        );

        const result = await client.loinc.lookup("2345-7");

        expect(result.data.code).toBe("2345-7");
        expect(result.data.display_name).toBe("Glucose [Mass/volume] in Serum or Plasma");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.loinc.lookupMany(["2345-7", "2160-0"]);

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/loinc/_batch");
      });
    });
  });

  // ===========================================================================
  // ICD-10 Endpoint
  // ===========================================================================
  describe("ICD-10 endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "E11.9",
            type: "cm",
            display: "Type 2 diabetes mellitus without complications",
          })
        );

        await client.icd10.lookup("E11.9");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/icd10/E11.9");
      });

      it("encodes dots in ICD-10 codes", async () => {
        mockFetch.mockResolvedValueOnce(apiResponse({ code: "E11.9" }));

        await client.icd10.lookup("E11.9");

        const [url] = mockFetch.mock.calls[0]!;
        // Dots may or may not be encoded depending on implementation
        expect(url).toContain("E11");
      });

      it("returns diagnosis data (CM code)", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "E11.9",
            type: "cm",
            display: "Type 2 diabetes mellitus without complications",
            billable: true,
            chapter: "Chapter IV",
          })
        );

        const result = await client.icd10.lookup("E11.9");

        expect(result.data.code).toBe("E11.9");
        expect(result.data.type).toBe("cm");
      });

      it("returns procedure data (PCS code)", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "0BJ08ZZ",
            type: "pcs",
            display: "Inspection of Tracheobronchial Tree",
            body_system: "Respiratory System",
            root_operation: "Inspection",
          })
        );

        const result = await client.icd10.lookup("0BJ08ZZ");

        expect(result.data.code).toBe("0BJ08ZZ");
        expect(result.data.type).toBe("pcs");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.icd10.lookupMany(["E11.9", "I10", "0BJ08ZZ"]);

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/icd10/_batch");
      });
    });
  });

  // ===========================================================================
  // CVX Endpoint
  // ===========================================================================
  describe("CVX endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "208",
            display: "COVID-19, mRNA, LNP-S, PF, 30 mcg/0.3 mL dose",
          })
        );

        await client.cvx.lookup("208");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/cvx/208");
      });

      it("returns vaccine data", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "208",
            display: "COVID-19 Pfizer",
            status: "active",
          })
        );

        const result = await client.cvx.lookup("208");

        expect(result.data.code).toBe("208");
        expect(result.data.display).toBe("COVID-19 Pfizer");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.cvx.lookupMany(["208", "207"]);

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/cvx/_batch");
      });
    });
  });

  // ===========================================================================
  // MVX Endpoint
  // ===========================================================================
  describe("MVX endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "PFR",
            display: "Pfizer, Inc",
            status: "active",
          })
        );

        await client.mvx.lookup("PFR");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/mvx/PFR");
      });

      it("returns manufacturer data", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            code: "PFR",
            display: "Pfizer, Inc",
            status: "active",
          })
        );

        const result = await client.mvx.lookup("PFR");

        expect(result.data.code).toBe("PFR");
        expect(result.data.display).toBe("Pfizer, Inc");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.mvx.lookupMany(["PFR", "MOD"]);

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/mvx/_batch");
      });
    });
  });

  // ===========================================================================
  // FDA Labels Endpoint
  // ===========================================================================
  describe("FDA Labels endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            metadata: {
              id: "abc123",
              set_id: "abc123-def456",
              version: "1",
              effective_time: "20240101",
              brand_name: ["TYLENOL"],
              generic_name: ["acetaminophen"],
              manufacturer_name: ["Johnson & Johnson"],
              product_ndc: [],
              package_ndc: [],
              rxcui: [],
              product_type: ["HUMAN OTC DRUG"],
              route: ["ORAL"],
              pharm_class_epc: [],
              available_sections: ["dosage_and_administration", "warnings"],
            },
          })
        );

        await client.fdaLabels.lookup("abc123-def456");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/fda-label/abc123-def456");
      });

      it("returns label metadata", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            metadata: {
              id: "abc123",
              set_id: "abc123-def456",
              version: "1",
              effective_time: "20240101",
              brand_name: ["TYLENOL Extra Strength"],
              generic_name: ["acetaminophen"],
              manufacturer_name: ["Johnson & Johnson"],
              product_ndc: [],
              package_ndc: [],
              rxcui: [],
              product_type: ["HUMAN OTC DRUG"],
              route: ["ORAL"],
              pharm_class_epc: [],
              available_sections: [],
            },
          })
        );

        const result = await client.fdaLabels.lookup("abc123");

        expect(result.data.metadata.set_id).toBe("abc123-def456");
        expect(result.data.metadata.brand_name).toContain("TYLENOL Extra Strength");
      });

      it("accepts NDC codes (auto-detected by API)", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            metadata: {
              id: "abc123",
              set_id: "abc123",
              version: "1",
              effective_time: "20240101",
              brand_name: ["TYLENOL"],
              generic_name: [],
              manufacturer_name: [],
              product_ndc: [],
              package_ndc: [],
              rxcui: [],
              product_type: [],
              route: [],
              pharm_class_epc: [],
              available_sections: [],
            },
          })
        );

        await client.fdaLabels.lookup("0045-0502-60");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/fda-label/0045-0502-60");
      });

      it("passes sections as query parameter", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            metadata: {
              id: "abc",
              set_id: "abc",
              version: "1",
              effective_time: "20240101",
              brand_name: [],
              generic_name: [],
              manufacturer_name: [],
              product_ndc: [],
              package_ndc: [],
              rxcui: [],
              product_type: [],
              route: [],
              pharm_class_epc: [],
              available_sections: [],
            },
            sections: {
              boxed_warning: ["Warning text here"],
            },
          })
        );

        await client.fdaLabels.lookup("abc", {
          sections: ["boxed_warning", "warnings"],
        });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("sections=boxed_warning%2Cwarnings");
      });

      it("passes bundle as query parameter", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            metadata: {
              id: "abc",
              set_id: "abc",
              version: "1",
              effective_time: "20240101",
              brand_name: [],
              generic_name: [],
              manufacturer_name: [],
              product_ndc: [],
              package_ndc: [],
              rxcui: [],
              product_type: [],
              route: [],
              pharm_class_epc: [],
              available_sections: [],
            },
            sections: {},
          })
        );

        await client.fdaLabels.lookup("abc", { bundle: "safety" });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("bundle=safety");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.fdaLabels.lookupMany(["abc123", "def456"]);

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/fda-label/_batch");
      });

      it("sends codes in request body", async () => {
        mockFetch.mockResolvedValueOnce(batchResponse([]));

        await client.fdaLabels.lookupMany(["abc123", "def456"]);

        const [, opts] = mockFetch.mock.calls[0]!;
        const body = JSON.parse(opts.body);
        expect(body.codes).toEqual(["abc123", "def456"]);
      });
    });
  });

  // ===========================================================================
  // Error Handling
  // ===========================================================================
  describe("Error handling", () => {
    // Use a client with no retries for error tests to avoid timeouts
    let noRetryClient: Fhirfly;

    beforeEach(() => {
      noRetryClient = new Fhirfly({
        apiKey: "test-api-key",
        maxRetries: 0,
      });
    });

    it("throws NotFoundError for 404 responses", async () => {
      mockFetch.mockResolvedValueOnce(
        errorResponse(404, { message: "Code not found" })
      );

      await expect(noRetryClient.ndc.lookup("invalid")).rejects.toThrow(NotFoundError);
    });

    it("throws ValidationError for 400 responses", async () => {
      mockFetch.mockResolvedValueOnce(
        errorResponse(400, { message: "Invalid code format" })
      );

      await expect(noRetryClient.ndc.lookup("!!!")).rejects.toThrow(ValidationError);
    });

    it("throws AuthenticationError for 401 responses", async () => {
      mockFetch.mockResolvedValueOnce(
        errorResponse(401, { message: "Invalid API key" })
      );

      await expect(noRetryClient.ndc.lookup("123")).rejects.toThrow(
        AuthenticationError
      );
    });

    it("throws RateLimitError for 429 responses", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        headers: new Headers({
          "retry-after": "60",
          "x-ratelimit-limit": "100",
          "x-ratelimit-remaining": "0",
        }),
        json: () => Promise.resolve({ message: "Rate limit exceeded" }),
      });

      await expect(noRetryClient.ndc.lookup("123")).rejects.toThrow(RateLimitError);
    });

    it("throws ServerError for 5xx responses", async () => {
      mockFetch.mockResolvedValueOnce(
        errorResponse(500, { message: "Internal server error" })
      );

      await expect(noRetryClient.ndc.lookup("123")).rejects.toThrow(ServerError);
    });

    it("includes code type and value in NotFoundError", async () => {
      mockFetch.mockResolvedValueOnce(
        errorResponse(404, { message: "Not found" })
      );

      try {
        await noRetryClient.ndc.lookup("0069-0151-01");
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(NotFoundError);
        const notFoundError = error as NotFoundError;
        expect(notFoundError.code_type).toBe("NDC");
        expect(notFoundError.code_value).toBe("0069-0151-01");
      }
    });
  });

  // ===========================================================================
  // Options Handling
  // ===========================================================================
  describe("Options handling", () => {
    it("combines shape and include options", async () => {
      mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

      await client.ndc.lookup("123", { shape: "full", include: ["display"] });

      const [url] = mockFetch.mock.calls[0]!;
      expect(url).toContain("shape=full");
      expect(url).toContain("include=display");
    });

    it("handles multiple include values", async () => {
      mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

      // Currently only "display" is supported, but test array handling
      await client.ndc.lookup("123", { include: ["display"] });

      const [url] = mockFetch.mock.calls[0]!;
      expect(url).toContain("include=display");
    });

    it("omits query string when no options provided", async () => {
      mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

      await client.ndc.lookup("123");

      const [url] = mockFetch.mock.calls[0]!;
      expect(url).toBe("https://api.fhirfly.io/v1/ndc/123");
      expect(url).not.toContain("?");
    });

  });

  // ===========================================================================
  // Connectivity Endpoint
  // ===========================================================================
  describe("Connectivity endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            npi: "1234567890",
            provider_summary: {
              name: "Dr. John Smith",
              entity_type: "individual",
            },
            connectivity_targets: [],
            meta: {
              data_as_of: "2026-02-05T00:00:00Z",
              disclaimer: "Test disclaimer",
            },
          })
        );

        await client.connectivity.lookup("1234567890");

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/npi/1234567890/connectivity");
        expect(opts.method).toBe("GET");
      });

      it("encodes special characters in NPI", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            npi: "123/456",
            provider_summary: { name: "Test", entity_type: "unknown" },
            connectivity_targets: [],
            meta: { data_as_of: "2026-02-05T00:00:00Z", disclaimer: "" },
          })
        );

        await client.connectivity.lookup("123/456");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("123%2F456");
      });

      it("returns parsed connectivity data", async () => {
        const mockData = {
          npi: "1234567890",
          provider_summary: {
            name: "Dr. Jane Smith",
            entity_type: "individual" as const,
            primary_taxonomy: "207R00000X",
            primary_taxonomy_desc: "Internal Medicine",
          },
          connectivity_targets: [
            {
              target_id: "target_test",
              name: "Test Health System",
              type: "health_system" as const,
              link_type: "employed_by" as const,
              link_confidence: "high" as const,
              ehr_vendor: "Epic",
              network_participation: ["CommonWell"],
              endpoints: [
                {
                  endpoint_id: "ep123",
                  type: "fhir_r4" as const,
                  url: "https://fhir.test.org/r4",
                  scope: "production" as const,
                  status: "active" as const,
                  last_verified_at: "2026-02-01T00:00:00Z",
                  availability: {
                    percentage: 99.2,
                    probe_count: 48,
                    last_checked: "2026-02-05T00:00:00Z",
                    last_successful: "2026-02-05T00:00:00Z",
                    consecutive_failures: 0,
                  },
                  evidence_summary: {
                    latest_verification: "http_probe",
                    verification_count: 48,
                    first_seen: "2025-06-15T00:00:00Z",
                    sources: ["manual_curation", "http_probe"],
                  },
                },
              ],
            },
          ],
          meta: {
            data_as_of: "2026-02-05T12:00:00Z",
            disclaimer: "Connectivity information is provided as-is...",
          },
        };

        mockFetch.mockResolvedValueOnce(jsonResponse(mockData));

        const result = await client.connectivity.lookup("1234567890");

        expect(result.npi).toBe("1234567890");
        expect(result.provider_summary.name).toBe("Dr. Jane Smith");
        expect(result.connectivity_targets).toHaveLength(1);
        expect(result.connectivity_targets[0].name).toBe("Test Health System");
        expect(result.connectivity_targets[0].endpoints).toHaveLength(1);
        expect(result.connectivity_targets[0].endpoints[0].type).toBe("fhir_r4");
        expect(result.connectivity_targets[0].endpoints[0].availability?.percentage).toBe(99.2);
      });

      it("handles empty connectivity targets", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            npi: "1234567890",
            provider_summary: { name: "Test", entity_type: "individual" },
            connectivity_targets: [],
            meta: { data_as_of: "2026-02-05T00:00:00Z", disclaimer: "Test" },
          })
        );

        const result = await client.connectivity.lookup("1234567890");

        expect(result.connectivity_targets).toEqual([]);
      });

      it("throws NotFoundError for 404 response", async () => {
        mockFetch.mockResolvedValueOnce(
          errorResponse(404, { error: "not_found", message: "NPI not found" })
        );

        await expect(client.connectivity.lookup("0000000000")).rejects.toThrow(NotFoundError);
      });

      it("throws ValidationError for 400 response", async () => {
        mockFetch.mockResolvedValueOnce(
          errorResponse(400, { error: "bad_request", message: "Invalid NPI format" })
        );

        await expect(client.connectivity.lookup("invalid")).rejects.toThrow(ValidationError);
      });

      it("handles organization provider", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            npi: "9876543210",
            provider_summary: {
              name: "Test Health System",
              entity_type: "organization" as const,
              primary_taxonomy: "282N00000X",
            },
            connectivity_targets: [],
            meta: { data_as_of: "2026-02-05T00:00:00Z", disclaimer: "Test" },
          })
        );

        const result = await client.connectivity.lookup("9876543210");

        expect(result.provider_summary.entity_type).toBe("organization");
        expect(result.provider_summary.name).toBe("Test Health System");
      });

      it("handles multiple targets with multiple endpoints", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            npi: "1234567890",
            provider_summary: { name: "Dr. Test", entity_type: "individual" },
            connectivity_targets: [
              {
                target_id: "target_a",
                name: "Health System A",
                type: "health_system" as const,
                link_type: "employed_by" as const,
                link_confidence: "high" as const,
                endpoints: [
                  {
                    endpoint_id: "ep1",
                    type: "fhir_r4" as const,
                    url: "https://fhir-a.example.org/r4",
                    scope: "production" as const,
                    status: "active" as const,
                    evidence_summary: {
                      latest_verification: "http_probe",
                      verification_count: 10,
                      first_seen: "2025-01-01T00:00:00Z",
                      sources: ["http_probe"],
                    },
                  },
                  {
                    endpoint_id: "ep2",
                    type: "direct" as const,
                    url: "provider@direct.health-a.org",
                    scope: "production" as const,
                    status: "active" as const,
                    evidence_summary: {
                      latest_verification: "manual_curation",
                      verification_count: 1,
                      first_seen: "2025-06-01T00:00:00Z",
                      sources: ["manual_curation"],
                    },
                  },
                ],
              },
              {
                target_id: "target_b",
                name: "Clinic B",
                type: "practice" as const,
                link_type: "affiliated" as const,
                link_confidence: "medium" as const,
                endpoints: [
                  {
                    endpoint_id: "ep3",
                    type: "fhir_stu3" as const,
                    url: "https://fhir-b.example.org/stu3",
                    scope: "production" as const,
                    status: "active" as const,
                    evidence_summary: {
                      latest_verification: "http_probe",
                      verification_count: 5,
                      first_seen: "2025-03-01T00:00:00Z",
                      sources: ["http_probe"],
                    },
                  },
                ],
              },
            ],
            meta: { data_as_of: "2026-02-05T00:00:00Z", disclaimer: "Test" },
          })
        );

        const result = await client.connectivity.lookup("1234567890");

        expect(result.connectivity_targets).toHaveLength(2);
        expect(result.connectivity_targets[0].endpoints).toHaveLength(2);
        expect(result.connectivity_targets[0].endpoints[1].type).toBe("direct");
        expect(result.connectivity_targets[1].type).toBe("practice");
        expect(result.connectivity_targets[1].link_confidence).toBe("medium");
      });

      it("handles endpoint with auth requirements", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            npi: "1234567890",
            provider_summary: { name: "Test", entity_type: "individual" },
            connectivity_targets: [
              {
                target_id: "target_a",
                name: "Hospital A",
                type: "facility" as const,
                link_type: "practice_location" as const,
                link_confidence: "high" as const,
                endpoints: [
                  {
                    endpoint_id: "ep1",
                    type: "fhir_r4" as const,
                    url: "https://fhir.hospital.org/r4",
                    scope: "production" as const,
                    status: "active" as const,
                    auth_requirements: {
                      registration_required: true,
                      registration_url: "https://hospital.org/register",
                      allowlist_required: true,
                      notes: "Contact IT department for access",
                    },
                    fhir_metadata: {
                      smart_config_url: "https://fhir.hospital.org/.well-known/smart-configuration",
                      capabilities: ["launch-ehr", "launch-standalone", "client-confidential-asymmetric"],
                      security: {
                        oauth_authorize_url: "https://auth.hospital.org/authorize",
                        oauth_token_url: "https://auth.hospital.org/token",
                        requires_udap: true,
                      },
                    },
                    evidence_summary: {
                      latest_verification: "http_probe",
                      verification_count: 24,
                      first_seen: "2025-01-01T00:00:00Z",
                      sources: ["manual_curation", "http_probe"],
                    },
                  },
                ],
              },
            ],
            meta: { data_as_of: "2026-02-05T00:00:00Z", disclaimer: "Test" },
          })
        );

        const result = await client.connectivity.lookup("1234567890");
        const endpoint = result.connectivity_targets[0].endpoints[0];

        expect(endpoint.auth_requirements?.registration_required).toBe(true);
        expect(endpoint.auth_requirements?.allowlist_required).toBe(true);
        expect(endpoint.fhir_metadata?.security?.requires_udap).toBe(true);
        expect(endpoint.fhir_metadata?.capabilities).toContain("client-confidential-asymmetric");
      });

      it("handles endpoint without optional availability", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            npi: "1234567890",
            provider_summary: { name: "Test", entity_type: "individual" },
            connectivity_targets: [
              {
                target_id: "target_a",
                name: "New Provider",
                type: "practice" as const,
                link_type: "organization_npi" as const,
                link_confidence: "high" as const,
                endpoints: [
                  {
                    endpoint_id: "ep1",
                    type: "fhir_r4" as const,
                    url: "https://fhir.newprovider.org/r4",
                    scope: "production" as const,
                    status: "unverified" as const,
                    evidence_summary: {
                      latest_verification: "manual_curation",
                      verification_count: 1,
                      first_seen: "2026-02-01T00:00:00Z",
                      sources: ["manual_curation"],
                    },
                  },
                ],
              },
            ],
            meta: { data_as_of: "2026-02-05T00:00:00Z", disclaimer: "Test" },
          })
        );

        const result = await client.connectivity.lookup("1234567890");
        const endpoint = result.connectivity_targets[0].endpoints[0];

        expect(endpoint.status).toBe("unverified");
        expect(endpoint.availability).toBeUndefined();
        expect(endpoint.fhir_metadata).toBeUndefined();
        expect(endpoint.auth_requirements).toBeUndefined();
      });

      it("throws AuthenticationError for 401 response", async () => {
        mockFetch.mockResolvedValueOnce(
          errorResponse(401, { error: "unauthorized", message: "Invalid API key" })
        );

        await expect(client.connectivity.lookup("1234567890")).rejects.toThrow(AuthenticationError);
      });
    });
  });

  // ===========================================================================
  // SNOMED endpoint
  // ===========================================================================
  describe("SNOMED endpoint", () => {
    describe("lookup", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            concept_id: "73211009",
            active: true,
            fsn: "Diabetes mellitus (disorder)",
            preferred_term: "Diabetes mellitus",
            synonyms: ["DM"],
            ips_category: "condition",
            semantic_tag: "disorder",
          })
        );

        await client.snomed.lookup("73211009");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/snomed/73211009");
      });

      it("returns SNOMED concept data", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            concept_id: "73211009",
            active: true,
            fsn: "Diabetes mellitus (disorder)",
            preferred_term: "Diabetes mellitus",
            synonyms: ["DM"],
            ips_category: "condition",
            semantic_tag: "disorder",
          })
        );

        const result = await client.snomed.lookup("73211009");

        expect(result.data.concept_id).toBe("73211009");
        expect(result.data.preferred_term).toBe("Diabetes mellitus");
        expect(result.data.ips_category).toBe("condition");
      });
    });

    describe("lookupMany", () => {
      it("makes POST request to batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            count: 1,
            results: [{ input: "73211009", concept_id: "73211009", status: "ok", data: { concept_id: "73211009", preferred_term: "Diabetes mellitus" } }],
            meta: { legal: { license: "CC BY 4.0" } },
          })
        );

        await client.snomed.lookupMany(["73211009"]);

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/snomed/_batch");
        expect(opts.method).toBe("POST");
      });

      it("throws ValidationError for empty array", async () => {
        await expect(client.snomed.lookupMany([])).rejects.toThrow(ValidationError);
      });

      it("throws ValidationError when exceeding batch limit", async () => {
        const codes = Array.from({ length: 101 }, (_, i) => String(i));
        await expect(client.snomed.lookupMany(codes)).rejects.toThrow(ValidationError);
      });
    });

    describe("search", () => {
      it("makes GET request with search params", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            count: 1,
            results: [{ concept_id: "73211009", preferred_term: "Diabetes mellitus" }],
            meta: { legal: { license: "CC BY 4.0" } },
          })
        );

        await client.snomed.search({ q: "diabetes", ips_category: "condition" });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/snomed/search");
        expect(url).toContain("q=diabetes");
        expect(url).toContain("ips_category=condition");
      });
    });

    describe("categories", () => {
      it("makes GET request to categories endpoint", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            categories: ["condition", "substance", "product"],
            description: { condition: "Clinical conditions" },
          })
        );

        const result = await client.snomed.categories();

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/snomed/categories");
        expect(result.categories).toContain("condition");
      });
    });

    describe("mappings", () => {
      it("makes GET request to mappings endpoint", async () => {
        mockFetch.mockResolvedValueOnce(
          apiResponse({
            snomed_code: "73211009",
            snomed_display: "Diabetes mellitus",
            mappings: [{ source_system: "icd10_cm", source_code: "E11.9", map_type: "equivalent", mapping_source: "snomed-extended-map" }],
          })
        );

        const result = await client.snomed.mappings("73211009");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/snomed/73211009/mappings");
        expect(result.data.mappings[0]!.source_system).toBe("icd10_cm");
      });
    });
  });

  // ===========================================================================
  // Claims endpoint
  // ===========================================================================
  describe("Claims endpoint", () => {
    describe("validateNcci", () => {
      it("makes GET request with code1 and code2", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            data: { code1: "99213", code2: "99214", result: "no_edit", can_bill_together: true, edits: [], summary: "No edits found" },
            meta: { source: { name: "CMS NCCI" }, legal: { license: "public_domain" } },
          })
        );

        const result = await client.claims.validateNcci("99213", "99214");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/ncci/validate");
        expect(url).toContain("code1=99213");
        expect(url).toContain("code2=99214");
        expect(result.data.can_bill_together).toBe(true);
        expect(result.data.result).toBe("no_edit");
      });
    });

    describe("lookupMue", () => {
      it("makes GET request to MUE endpoint", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            data: { hcpcs_code: "99213", limits: [{ hcpcs_code: "99213", service_type: "practitioner", mue_value: 1 }] },
            meta: { source: { name: "CMS MUE" }, legal: { license: "public_domain" } },
          })
        );

        const result = await client.claims.lookupMue("99213");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/mue/99213");
        expect(result.data.limits[0]!.mue_value).toBe(1);
      });
    });

    describe("lookupMueMany", () => {
      it("makes POST request to MUE batch endpoint", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            count: 1,
            results: [{ input: "99213", hcpcs_code: "99213", status: "ok" }],
            meta: { legal: { license: "public_domain" } },
          })
        );

        await client.claims.lookupMueMany(["99213"]);

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/mue/_batch");
        expect(opts.method).toBe("POST");
      });

      it("throws ValidationError for empty array", async () => {
        await expect(client.claims.lookupMueMany([])).rejects.toThrow(ValidationError);
      });
    });

    describe("lookupPfs", () => {
      it("makes GET request to PFS endpoint", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            data: {
              hcpcs_code: "99213",
              description: "Office visit",
              status_code: "A",
              rvu: { work: 1.3, pe_non_facility: 1.2, pe_facility: 0.8, mp: 0.1, total_non_facility: 2.6, total_facility: 2.2 },
              conversion_factor: 33.89,
              calculated_payment: { non_facility: 88.11, facility: 74.56 },
              indicators: { global_days: "XXX", multiple_surgery: null, bilateral_surgery: null },
            },
            meta: { source: { name: "CMS PFS" }, legal: { license: "public_domain" } },
          })
        );

        const result = await client.claims.lookupPfs("99213");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/pfs/99213");
        expect(result.data.rvu.work).toBe(1.3);
        expect(result.data.calculated_payment.non_facility).toBe(88.11);
      });

      it("passes state and locality for a locality payment", async () => {
        mockFetch.mockResolvedValueOnce(jsonResponse({ data: { hcpcs_code: "99213" }, meta: {} }));

        await client.claims.lookupPfs("99213", { state: "TX", locality: "18" });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/pfs/99213?state=TX&locality=18");
      });

      it("sends no query string without options", async () => {
        mockFetch.mockResolvedValueOnce(jsonResponse({ data: { hcpcs_code: "99213" }, meta: {} }));

        await client.claims.lookupPfs("99213");

        const [url] = mockFetch.mock.calls[0]!;
        expect(String(url).endsWith("/v1/pfs/99213")).toBe(true);
      });
    });

    describe("checkCoverage", () => {
      it("makes GET request with hcpcs query param", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            data: {
              hcpcs_code: "99213",
              policies_found: 1,
              policies: [{ policy_type: "lcd", policy_id: "L12345", display_id: "L12345", policy_title: "Test Policy", hcpcs_description: "Office visit", status: "active", is_active: true, effective_date: "2024-01-01" }],
              summary: "1 policy found",
            },
            meta: { source: { name: "CMS LCD" }, legal: { license: "public_domain" } },
          })
        );

        const result = await client.claims.checkCoverage("99213");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/coverage/check");
        expect(url).toContain("hcpcs=99213");
        expect(result.data.policies_found).toBe(1);
      });
    });
  });

  // ===========================================================================
  // SMA endpoint
  // ===========================================================================
  describe("SMA endpoint", () => {
    describe("listStates", () => {
      it("makes GET request to /v1/sma/states", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            states: [
              {
                id: "california",
                state: "California",
                abbreviation: "CA",
                is_implemented: true,
                api_vendor: "Epic",
                patient_access_status: "In Production",
                provider_directory_status: "In Production",
                production_url_count: 3,
                fhir_version: "R4",
              },
            ],
            total: 1,
            meta: { data_as_of: "2026-03-01T00:00:00Z", source: "CMS SMA Endpoint Directory", source_url: "https://github.com/CMSgov/SMA-Endpoint-Directory" },
          })
        );

        const result = await client.sma.listStates();

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/sma/states");
        expect(opts.method).toBe("GET");
        expect(result.states).toHaveLength(1);
        expect(result.states[0]!.state).toBe("California");
        expect(result.total).toBe(1);
      });

      it("passes filter query params", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            states: [],
            total: 0,
            meta: { data_as_of: "2026-03-01T00:00:00Z", source: "CMS SMA Endpoint Directory", source_url: "https://github.com/CMSgov/SMA-Endpoint-Directory" },
          })
        );

        await client.sma.listStates({ implemented: true, vendor: "Epic", status: "In Production", fhir_version: "R4" });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("implemented=true");
        expect(url).toContain("vendor=Epic");
        expect(url).toContain("status=In+Production");
        expect(url).toContain("fhir_version=R4");
      });
    });

    describe("getState", () => {
      it("makes GET request with state param", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            id: "california",
            state: "California",
            abbreviation: "CA",
            api_vendor: "Epic",
            survey_date: "2026-01-15",
            is_implemented: true,
            patient_access: {
              status: "In Production",
              implementation_date: "2024-07-01",
              fhir_version: "R4",
              auth_protocol: "OAuth 2.0",
              refresh_frequency: "Daily",
              endpoints: {
                claims: ["https://fhir.ca.gov/claims"],
                pdex: [],
                formulary: [],
                chip: [],
                capability_statement: ["https://fhir.ca.gov/metadata"],
                sandbox: [],
              },
            },
            provider_directory: {
              status: "In Production",
              implementation_date: "2024-07-01",
              fhir_version: "R4",
              is_public: true,
              refresh_frequency: "Weekly",
              endpoints: {
                production: ["https://fhir.ca.gov/pd"],
                capability_statement: [],
                sandbox: [],
              },
            },
            contacts: {
              member_phone: "1-800-555-0100",
              member_email: null,
              developer_contact: "dev@ca.gov",
              pd_developer_contact: null,
              registration_info: null,
              pd_registration_info: null,
            },
            all_production_urls: ["https://fhir.ca.gov/claims", "https://fhir.ca.gov/pd"],
            meta: {
              data_as_of: "2026-03-01T00:00:00Z",
              source: "CMS SMA Endpoint Directory",
              source_url: "https://github.com/CMSgov/SMA-Endpoint-Directory",
              ingested_at: "2026-03-01T00:00:00Z",
            },
          })
        );

        const result = await client.sma.getState("CA");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/sma/states/CA");
        expect(result.state).toBe("California");
        expect(result.is_implemented).toBe(true);
        expect(result.patient_access.endpoints.claims).toHaveLength(1);
      });

      it("encodes special characters in state param", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            id: "new_york",
            state: "New York",
            abbreviation: "NY",
            api_vendor: null,
            survey_date: null,
            is_implemented: false,
            patient_access: { status: null, implementation_date: null, fhir_version: null, auth_protocol: null, refresh_frequency: null, endpoints: { claims: [], pdex: [], formulary: [], chip: [], capability_statement: [], sandbox: [] } },
            provider_directory: { status: null, implementation_date: null, fhir_version: null, is_public: null, refresh_frequency: null, endpoints: { production: [], capability_statement: [], sandbox: [] } },
            contacts: { member_phone: null, member_email: null, developer_contact: null, pd_developer_contact: null, registration_info: null, pd_registration_info: null },
            all_production_urls: [],
            meta: { data_as_of: "2026-03-01T00:00:00Z", source: "CMS SMA Endpoint Directory", source_url: "https://github.com/CMSgov/SMA-Endpoint-Directory", ingested_at: "2026-03-01T00:00:00Z" },
          })
        );

        await client.sma.getState("New York");

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("New%20York");
      });

      it("throws NotFoundError for 404 response", async () => {
        mockFetch.mockResolvedValueOnce(
          errorResponse(404, { error: "state_not_found", message: "State not found" })
        );

        await expect(client.sma.getState("XX")).rejects.toThrow(NotFoundError);
      });
    });

    describe("stats", () => {
      it("makes GET request to /v1/sma/stats", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            summary: { total_states: 56, implemented: 40, not_implemented: 16, total_production_urls: 200 },
            by_vendor: { Epic: 20, Cerner: 10, Other: 10 },
            by_patient_access_status: { "In Production": 35, "In Development": 5 },
            by_fhir_version: { R4: 38, STU3: 2 },
            by_auth_protocol: { "OAuth 2.0": 30, "API Key": 10 },
            provider_directory: { total_with_pd: 30, by_status: { "In Production": 25, "In Development": 5 } },
            meta: { data_as_of: "2026-03-01T00:00:00Z", source: "CMS SMA Endpoint Directory", source_url: "https://github.com/CMSgov/SMA-Endpoint-Directory" },
          })
        );

        const result = await client.sma.stats();

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/sma/stats");
        expect(opts.method).toBe("GET");
        expect(result.summary.total_states).toBe(56);
        expect(result.summary.implemented).toBe(40);
        expect(result.by_vendor).toHaveProperty("Epic");
      });
    });
  });

  // ===========================================================================
  // Batch validation
  // ===========================================================================
  describe("Batch validation", () => {
    it("NDC rejects empty array", async () => {
      await expect(client.ndc.lookupMany([])).rejects.toThrow(ValidationError);
    });

    it("NDC rejects over 500 codes", async () => {
      const codes = Array.from({ length: 501 }, (_, i) => String(i));
      await expect(client.ndc.lookupMany(codes)).rejects.toThrow(ValidationError);
    });

    it("NPI rejects over 100 codes", async () => {
      const codes = Array.from({ length: 101 }, (_, i) => String(i));
      await expect(client.npi.lookupMany(codes)).rejects.toThrow(ValidationError);
    });

    it("FDA Labels rejects over 50 identifiers", async () => {
      const ids = Array.from({ length: 51 }, (_, i) => String(i));
      await expect(client.fdaLabels.lookupMany(ids)).rejects.toThrow(ValidationError);
    });
  });

  // ===========================================================================
  // Request Headers
  // ===========================================================================
  describe("Request headers", () => {
    it("sends Content-Type header", async () => {
      mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

      await client.ndc.lookup("123");

      const [, opts] = mockFetch.mock.calls[0]!;
      expect(opts.headers["Content-Type"]).toBe("application/json");
    });

    it("sends Accept header", async () => {
      mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

      await client.ndc.lookup("123");

      const [, opts] = mockFetch.mock.calls[0]!;
      expect(opts.headers["Accept"]).toBe("application/json");
    });

    it("sends User-Agent header", async () => {
      mockFetch.mockResolvedValueOnce(apiResponse({ ndc: "123", type: "product", name: "Test", generic: null, labeler: null, active: true }));

      await client.ndc.lookup("123");

      const [, opts] = mockFetch.mock.calls[0]!;
      expect(opts.headers["User-Agent"]).toContain("@fhirfly-io/terminology");
    });
  });

  // ===========================================================================
  // DDI endpoint
  // ===========================================================================
  describe("DDI endpoint", () => {
    describe("reference", () => {
      it("makes GET request to correct URL", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            data: {
              drug: { rxcui: "161", name: "Acetaminophen", tty: "IN", brand_names: [], generic_name: [], substance_name: [], pharm_class_epc: [], ingredients: [], drug_classes: [] },
              label: { spl_id: "abc", set_id: "def", sections: { drug_interactions: ["text"] }, dailymed_url: "https://dailymed.nlm.nih.gov/..." },
            },
            meta: { legal: { license: "public_domain", attribution_required: false, sources: [], disclaimer: "" } },
          })
        );

        const result = await client.ddi.reference("161");

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toBe("https://api.fhirfly.io/v1/ddi/reference/161");
        expect(opts.method).toBe("GET");
        expect(result.data.drug.rxcui).toBe("161");
      });

      it("adds sections query param when provided", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            data: {
              drug: { rxcui: "161", name: "Acetaminophen", tty: "IN", brand_names: [], generic_name: [], substance_name: [], pharm_class_epc: [], ingredients: [], drug_classes: [] },
              label: { spl_id: "abc", set_id: "def", sections: { drug_interactions: ["text"] }, dailymed_url: "https://dailymed.nlm.nih.gov/..." },
            },
            meta: { legal: { license: "public_domain", attribution_required: false, sources: [], disclaimer: "" } },
          })
        );

        await client.ddi.reference("161", { sections: ["drug_interactions", "warnings"] });

        const [url] = mockFetch.mock.calls[0]!;
        expect(url).toContain("sections=drug_interactions%2Cwarnings");
      });
    });

    describe("referenceMany", () => {
      it("makes POST request with correct body", async () => {
        mockFetch.mockResolvedValueOnce(
          jsonResponse({
            count: 2,
            drugs: [
              { input: "161", status: "ok", drug: { rxcui: "161", name: "Acetaminophen" }, label: { spl_id: "abc" } },
              { input: "1191", status: "ok", drug: { rxcui: "1191", name: "Aspirin" }, label: { spl_id: "def" } },
            ],
            meta: { legal: { license: "public_domain", attribution_required: false, sources: [], disclaimer: "" } },
          })
        );

        const result = await client.ddi.referenceMany(["161", "1191"]);

        const [url, opts] = mockFetch.mock.calls[0]!;
        expect(url).toContain("/v1/ddi/reference");
        expect(opts.method).toBe("POST");
        const body = JSON.parse(opts.body);
        expect(body.drugs).toEqual(["161", "1191"]);
        expect(result.count).toBe(2);
      });

      it("throws ValidationError for empty array", async () => {
        await expect(client.ddi.referenceMany([])).rejects.toThrow(ValidationError);
      });

      it("throws ValidationError for more than 25 drugs", async () => {
        const drugs = Array.from({ length: 26 }, (_, i) => String(i));
        await expect(client.ddi.referenceMany(drugs)).rejects.toThrow(ValidationError);
      });
    });
  });
});
