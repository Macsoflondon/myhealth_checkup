# Medical Diagnosis sync

- Five jobs read a fifth of the pages each. The last one also looks after products no stored test has. Why: one run in five reads new pages.
- A new product under `/exam/profiles/` is added, five a run at most. A single test under `/exam/all-tests/` is counted in the run log and never added. Why: we list the provider's profiles and 11 of its 720 single tests (31/12/2026), most of them one allergen or one marker, so adding them all is the owner's decision.
- A hidden test comes back only under the shared rule (`readRetired`), however long ago a job hid it. One a person switched off becomes a review item while it is on sale. Why: this sync had its own rule, which forgot a hidden test after 14 days.
- A price row that is empty (no amount, no basket button) is a test the provider does not sell now, not an unreadable page. Why: Sputum and Lupus Anticoagulant stay in the shop like that.
- During a sale the price is the one inside `<ins>`. Why: the old price comes first on the page.
- A description comes from the page's og:description, else from its product record (`medicalDiagnosisDescription`). The text between the title and the price is never read. Why: on a page with neither it is the site's menu and company blurb.
- The page's og:image is stored only when it is the product's own (`productPicture`) and it loads. The site's logo, which a page without a picture names, is never stored, and a stored one is removed (`pictures_removed` in the run log). Why: 29 listed tests showed the logo as their picture.
