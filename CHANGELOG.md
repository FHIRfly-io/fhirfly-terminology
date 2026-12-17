# Changelog

## [0.16.0] - 2026-12-17

### Added
- PFS: `lookupPfs(hcpcs, { state, locality })` returns `data.locality_payment`, the Medicare amount for that locality after its GPCI adjustment (`PfsLookupOptions`, `PfsLocalityPayment`). Every PFS response now has `data.payment_basis: "national"`, because `calculated_payment` is the national, unadjusted amount.
- NPI: `other_organization_names` (`[{ name, type: "dba" | "former_legal_name" | "other" }]`) on the standard and full shapes, from the NPPES other-name file. NPI search also matches these names, so an organization can now be found by its DBA.

### Changed
- NPI examples use NPIs with a valid check digit (`1234567893`, `1987654328`). The API now rejects a malformed check digit with `400 invalid_npi` instead of `404`, so the old examples `1234567890` and `0987654321` no longer resolve.

## [0.15.0] - 2026-12-17

### Added
- NCCI: `data.result` (`no_edit` | `modifier_allowed` | `not_allowed`), and on each edit `column1_code`, `column2_code` and `modifier_indicator_display`. `can_bill_together: false` alone did not say whether a modifier could make the pair payable, or which code would be denied.

## [0.14.1] - 2026-11-25

### Changed
- SMA: `api_vendor` / `vendor` documented as always null. CMS stopped publishing the vendor in the SMA Endpoint Directory in March 2026; the fields are kept for compatibility.
- Examples use a current NDC (`58151-155-77`, Lipitor 10 mg). The old example `0069-0151-01` no longer resolves.

### Fixed
- Source maps are no longer included in the published package.

## [0.14.0] - 2026-03-25

### Added
- DDI Reference endpoint: `ddi.reference()` and `ddi.referenceMany()` for multi-drug interaction lookups
- Returns FDA-approved interaction text, warnings, RxNorm drug classes, ingredients, and DailyMed links

All notable changes to this project will be documented in this file.

## [0.10.1] - 2026-03-10

### Added
- `SourceInfo` interface for data provenance (name, url, version, fhirfly_updated_at, components)
- Optional `source` field on `BatchResponse.meta` (included when shape=full)

## [0.8.1] - 2026-03-02

### Changed
- Migrated repository URLs from GitHub to GitLab

## [0.8.0] - 2026-02-23

### Added
- Claims endpoint with `validateNcci()`, `lookupMue()`, `lookupPfs()`, `checkCoverage()` methods
- Batch validation for all endpoints with configurable limits
- SNOMED and Claims test suites

### Fixed
- NPI type drift between SDK and API response shapes
- Batch limits corrected per endpoint (NDC=500, FDA Labels=50, others=100)
- User-Agent header and package references
- NDC JSDoc documentation

### Changed
- Rewrote README with complete API coverage
- Removed dead `batchSize` option, capped retry sleep duration, updated package keywords

## [0.7.1] - 2026-02-17

### Changed
- Added copyright headers to all source files

## [0.7.0] - 2026-02-17

### Fixed
- Aligned SDK types with API response shapes for NDC, LOINC, NPI, MVX, and FDA Labels

### Added
- Pre-commit hooks: identity leak scan, secret detection, typecheck, lint

## [0.6.1] - 2026-02-17

### Added
- Initial public release
- 10 endpoint classes: NDC, NPI, RxNorm, LOINC, ICD-10, CVX, MVX, FDA Labels, SNOMED, Connectivity
- Fetch-based HTTP client with retry logic and timeout handling
- Error hierarchy: `FhirflyError` → `ApiError`, `NetworkError`, `TimeoutError`
- Compact / Standard / Full type shape variants per endpoint
- Dual ESM/CJS build with TypeScript declarations

[0.8.1]: https://gitlab.com/fhirfly-io/fhirfly-terminology/-/compare/v0.8.0...v0.8.1
[0.8.0]: https://gitlab.com/fhirfly-io/fhirfly-terminology/-/compare/v0.7.1...v0.8.0
[0.7.1]: https://gitlab.com/fhirfly-io/fhirfly-terminology/-/compare/v0.7.0...v0.7.1
[0.7.0]: https://gitlab.com/fhirfly-io/fhirfly-terminology/-/compare/v0.6.1...v0.7.0
[0.6.1]: https://gitlab.com/fhirfly-io/fhirfly-terminology/-/releases/v0.6.1
