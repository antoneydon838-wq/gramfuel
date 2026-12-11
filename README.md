# GramFuel

GramFuel estimates the calories in weighed portions of a searchable catalog of chicken, beef, lamb, pork, turkey, salmon, bass, tuna and prawns. Open `index.html` in a browser, search for a food, select the matching preparation, and enter the grams. Add the portion to your log to keep a running total. The log is saved in the current browser.

## USDA reference values

| Preparation | kcal per 100 g | kcal per gram | USDA FoodData Central |
| --- | ---: | ---: | --- |
| Chicken breast, raw, skinless and boneless | 120 | 1.20 | [171077](https://fdc.nal.usda.gov/food-details/171077/nutrients) |
| Chicken breast, roasted, meat only | 165 | 1.65 | [171477](https://fdc.nal.usda.gov/food-details/171477/nutrients) |
| Chicken breast, simmered, using the USDA stewed meat-only entry | 151 | 1.51 | [171478](https://fdc.nal.usda.gov/food-details/171478/nutrients) |
| Beef mince, 90% lean / 10% fat, raw | 176 | 1.76 | [174030](https://fdc.nal.usda.gov/food-details/174030/nutrients) |
| Beef mince, 90% lean / 10% fat, pan-browned crumbles | 230 | 2.30 | [171794](https://fdc.nal.usda.gov/food-details/171794/nutrients) |

Multiply edible grams by kcal per gram. For example, 200 g of chicken breast is about 240 kcal raw, 330 kcal roasted or 302 kcal simmered. A 200 g portion of beef mince is about 352 kcal raw or 460 kcal pan-browned. Use the preparation that matches the weight you measured. A portion of meat usually loses water as it cooks, so comparing raw and cooked values at the same weight compares different amounts of the original meat.

Values are estimates. Moisture and preparation affect calorie density. The reference entries cover plain meat, with any oils or sauces outside the estimate.

## Beef catalog

The app includes 960 USDA FoodData Central SR Legacy entries with descriptions starting with `Beef,`. Those records cover cuts, mince at different fat levels, organ meats and processed beef. The two previously supported mince options retain their original log keys.

`beef-catalog.js` stores the other 958 records from the [April 2018 USDA SR Legacy CSV download](https://fdc.nal.usda.gov/download-datasets/). Each record uses its USDA description and the Energy value (nutrient 1008, kcal per 100 g), joined by FDC ID. The app links each selection to the corresponding USDA record. Some cuts lack a reference entry for a particular preparation or trim.

## Chicken catalog

GramFuel includes all 204 entries beginning with `Chicken,` from the same USDA SR Legacy CSV release. The three original chicken breast entries retain their log keys. The other 201 entries live in `chicken-catalog.js` and use the USDA descriptions and nutrient 1008 values. Entries include cuts, whole chicken, skin and offal, and selected prepared chicken products. Match the cut, skin and preparation to the edible portion weighed.

## Lamb catalog

GramFuel includes all 295 entries beginning with `Lamb,` from the USDA SR Legacy CSV release. The entries in `lamb-catalog.js` include Australian, New Zealand and US reference foods with their USDA descriptions and nutrient 1008 values. Match the cut, cooking method and whether you weighed lean meat alone or meat with fat. Exclude bones from the entered weight.

## Pork catalog

GramFuel includes all 324 entries beginning with `Pork,` from the USDA SR Legacy CSV release. The entries in `pork-catalog.js` use the USDA descriptions and nutrient 1008 energy values. Match the cut, fat trim and preparation, including fresh versus cured pork, to the edible portion weighed.

## Turkey catalog

GramFuel includes all 107 entries beginning with `Turkey,` from the USDA SR Legacy CSV release. The entries in `turkey-catalog.js` use the USDA descriptions and nutrient 1008 energy values. Match the cut, skin, fat percentage and preparation to the edible portion weighed.

## Salmon catalog

GramFuel includes 46 salmon food entries from the USDA SR Legacy CSV release. The entries in `salmon-catalog.js` use USDA descriptions and nutrient 1008 energy values. Choose the species, wild or farmed source, preparation and drained or undrained weight where applicable. Dry heat is the closest reference for plain air-fried salmon. The source generally describes salmon by species and preparation, with limited data for individual cuts such as belly and tail.

## Bass catalog

GramFuel includes 6 bass entries from the USDA SR Legacy CSV release. The entries in `bass-catalog.js` use USDA descriptions and nutrient 1008 energy values. Match the species group and preparation to the edible portion weighed. The general sea bass entry groups multiple species.

## Tuna catalog

GramFuel includes 15 tuna entries from the USDA SR Legacy CSV release. The entries in `tuna-catalog.js` use USDA descriptions and nutrient 1008 energy values. Choose the species and preparation for fresh tuna. For canned tuna, match the packing liquid and weigh the drained solids.

## Prawn catalog

GramFuel includes 7 shrimp reference entries from USDA SR Legacy. Search for prawns or shrimp. For plain raw or cooked prawns, enter the weight of the peeled edible meat, excluding the shell, head and any uneaten tail.

## Eggs category

The Eggs category lists all 25 USDA SR Legacy entries beginning with `Egg,`, using nutrient 1008 for energy. It covers whole chicken eggs, whites and yolks, plus whole raw duck, goose, quail and turkey eggs. Search accepts everyday terms such as boiled eggs and omelette. For fresh eggs, enter the weight without the shell.

## Vegetables category

The Vegetables category starts with 25 plain potato and sweet potato entries from USDA SR Legacy. Options include raw, boiled, baked and microwaved preparations, with skin, flesh, variety and salt details when available. Plain air-fried potatoes can use a baked reference when weighed cooked. For packaged frozen chips, enter the product’s energy using the nutrition-label calculator.
