# Data provenance and redistribution review

## Public mirror policy v2.6.7

Only signed release metadata, project allow/block rules and categories approved in [the source policy](config/redistribution.json) are eligible. The mirror checks the published provenance, refuses stale or fallback sources, and excludes unknown or changed inputs. It contains no combined zone or complete Family dataset. The policy governs the additional Pages copy. Original GitHub Releases and existing DNS inputs remain separate and are not cleared by this policy.

Adult, fakenews and doh-bypass use [HaGeZi](https://github.com/hagezi/dns-blocklists) lists. Gambling also includes [JudolGuard](upstream-licenses/JudolGuard.txt) with attribution. The transformed text data is offered under [GPL-3.0](upstream-licenses/HaGeZi-GPL-3.0.txt), retaining the JudolGuard CC BY 4.0 notice. GarDev normalizes, filters, merges and sorts hostnames. See the dated mirror notice and sources.json. No endorsement is implied.

For the remaining inputs, do not expand redistribution without reviewing the provider terms and recording evidence. The original operator must resolve the outstanding permissions or replace sources before claiming full redistribution rights.

GarDev code is MIT. Data is evaluated separately. See [SOURCES.md](SOURCES.md), [feed configuration](config/feeds.json) and [retained notices](upstream-licenses/). This inventory records known licenses and unresolved items. A public URL or availability through a mirror does not establish permission for redistribution or a paid service.

| Input | Evidence and action for a publisher |
|---|---|
| Komdigi TrustPositif and Alsyundawy mirror | [Komdigi](https://trustpositif.komdigi.go.id/) and [mirror](https://github.com/alsyundawy/TrustPositif). Redistribution grant not established in this review. Confirm terms before republishing. |
| HaGeZi TIF, Pro, NSFW, gambling, fake, DoH bypass | [GPL v3 text](https://github.com/hagezi/dns-blocklists/blob/main/LICENSE). Review scope for generated data, preserve notices and applicable redistribution obligations. |
| ShadowWhisperer | [Unlicense notice](upstream-licenses/ShadowWhisperer.txt). Preserve origin. |
| Phishing Army domains and hosts | [Usage policy](https://phishing.army/license/). Underlying providers can impose separate terms. Confirm rights for commercial use and feeds derived from the list. |
| PhishDestroy active and list, DurableNapkin, Phishing.Database | MIT notices retained in upstream-licenses. Preserve attribution, license and source-specific notices. |
| UT1 Prigent Crypto via Firebog | [UT1](https://dsi.ut-capitole.fr/blacklists/index_en.php) describes Creative Commons terms. Confirm the exact grant for the repackaged feed with the provider. |
| NoCoin | [Project and MIT license](https://github.com/hoshsadiq/adblock-nocoin-list). Preserve [copyright and license](upstream-licenses/NoCoin.txt). |
| StevenBlack hosts | [Source table](https://github.com/StevenBlack/hosts). The project combines separately licensed sources. Review each applicable notice. |
| EasyPrivacy via Firebog | [EasyList licensing](https://easylist.to/pages/licence.html). Review dual licensing and derivative feed attribution before distribution. |
| JudolGuard | [CC BY 4.0 notice](upstream-licenses/JudolGuard.txt) includes filtering and aggregation changes. |
| OJK and Android botnet reviews | See original reports linked in SOURCES.md. Hand-reviewed indicators only. No blanket grant to republish reports established. |
| IANA, Tranco, Public Suffix List | Used for validation and exclusions. Tranco control sample attribution in SOURCES.md. Preserve provenance and check current terms when replacing the sample. |

For a new publisher, review unresolved inputs and obtain permission or replace them before setting RPZ_MODE to publish. Existing upstream selection has not been changed by this review. Revisit on upstream changes. This inventory is not a legal clearance.
