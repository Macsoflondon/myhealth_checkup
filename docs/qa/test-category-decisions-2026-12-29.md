# Category page of every test, 29/12/2026

Every listed test, and the 26 tests the price syncs are about to add, was read by hand: its name, its biomarkers and the section its provider keeps it in. The full list, with the page before and after and the reason, is `test-category-decisions-2026-12-29.csv` beside this file. The migration `*_category_pages_and_confirmed_tests.sql` holds the same 765 rows, and `src/lib/ci/__tests__/category-pages.test.ts` fails if the two ever differ.

208 of the 739 listed tests move: Medichecks 97, Clinilabs 43, Lola Health 30, Medical Diagnosis 16, Randox 10, London Medical Laboratory 6, Goodbody Clinic 4, EDGE 2.

| Category           | Public page                         | Before | After | About to be added |
| ------------------ | ----------------------------------- | -----: | ----: | ----------------: |
| general-health     | `/wellness`                         |    190 |   166 |                 6 |
| vitamins           | `/tests/vitamins`                   |     78 |    87 |                 4 |
| sexual-health      | `/compare?category=sexual-health`   |     57 |    64 |                 0 |
| mens-health        | `/tests/mens-health`                |     45 |    46 |                 3 |
| heart              | `/tests/heart`                      |     45 |    41 |                 1 |
| fertility          | `/fertility-tests`                  |     31 |    38 |                 3 |
| womens-health      | `/tests/womens-health`              |     34 |    39 |                 3 |
| cancer-screening   | `/tests/cancer`                     |     36 |    38 |                 1 |
| thyroid            | `/tests/thyroid`                    |     49 |    37 |                 0 |
| hormones           | `/tests/hormones`                   |     54 |    38 |                 0 |
| sports-performance | `/sports-performance`               |     24 |    28 |                 0 |
| allergy-testing    | `/wellness?subcategory=allergy`     |     19 |    26 |                 3 |
| gut                | `/tests/gut`                        |     30 |    22 |                 1 |
| liver              | `/wellness?subcategory=liver`       |      9 |    26 |                 0 |
| diabetes           | `/tests/diabetes`                   |     16 |    22 |                 0 |
| kidney-health      | `/wellness?subcategory=kidney`      |      7 |    16 |                 0 |
| genetic-testing    | `/compare?category=genetic-testing` |      3 |     5 |                 1 |
| antibody           | `none`                              |     12 |     0 |                 0 |
| Total              |                                     |    739 |   739 |                26 |

## How a page was chosen

- The page a visitor would look on, and the same page for the same test from every provider. A check over tests with one biomarker, and over tests with the same name, found three differences, all intended: Clinilabs sells its quantitative hCG test for tumour monitoring, the high sensitivity CRP test is a heart risk marker while plain CRP is not, and progesterone tests sold to confirm ovulation are on fertility while plain progesterone is on hormones.
- A panel that covers several body systems stays on general health.
- PSA tests are on cancer screening, testosterone tests on men's health, and single reproductive hormones on hormones. The men's prostate page and the hormone page list them too.
- Hepatitis tests are on sexual health with the providers' other hepatitis tests. Immunity to childhood infections, blood groups, autoimmune antibodies and other infections have no page of their own and are on general health.
- A genetic test is on the page of the condition it is for. Genetic testing holds the ones with no such page, and the two haemochromatosis gene tests, which nobody would look for among vitamins.
- A second reader checked all 765 rows and moved eight: globulin and total protein to liver (four), plain progesterone to hormones (three) and the EDGE RED-S test to sports.
- No page listed the old `antibody` category. Its 12 tests moved.

## What keeps it right

The order is in `category_for_test()`: a confirmed test keeps its page through every sync, then the rule for the provider's section applies, then the page the test already has. A new test nobody has placed is on general health. Crux Control lists every listed test without a confirmed page under Audit centre, Category normaliser, until an admin confirms it.
