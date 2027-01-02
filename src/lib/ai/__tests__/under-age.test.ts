import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isForUnder18 } from "../../../../supabase/functions/_shared/under-age";

const UNDER_18 = `
My lad has just started year 7 and is always tired
Iron test for my son, he's in reception
my 15yr old is a fussy eater
test for a 9-year-old girl
our youngest is 4 and pale
Can I order this for my granddaughter? She is eleven
I'm in year 11 and always tired
doing my GCSEs and exhausted
vitamin d for babies
can a minor take this test
my son is at primary school and has no energy
sixteen and want a thyroid test
female, 16, hair loss
I am 17 and a half
he just turned 13
my kid's iron
blood test for 6 months old
I'm turning 18 in June
how do I get bloods for my newborn
Age: 14
under 18s test
paediatric blood test
DS7 is pale
my eldest is 10, she gets dizzy
can my 2 yr old have a finger prick
children's blood test
my child's vitamin D
she's 5 and a half and pale
my nephew turns 18 next month
He has just started secondary school and is exhausted
our firstborn is 3
my 5 year old is tired
My 5-Year-Old Is Tired!
a blood test for my 5 yr old
blood test for a 5yr old
my 5 yar old needs an iron test
my five year old is always tired
my son is 12
my son is 12 and always tired
My daughter's 9, she is tired
my daughter, 9, is tired
my daughter (12) has no energy
she is 9
she's 9 and tired
he is only 7
aged 7
aged 5, always tired
daughter aged 5
age 15, tired
vitamin test, aged 7 months
16yo
16yo male, low energy
tired 16 yo
15 y/o girl
my 17 year old wants a testosterone test
my son is 17
18 month old with a rash
my 6 week old baby
I am 40 and my son is 10
I am 40, my daughter is 9 and has no energy
my 2 sons are 8 and 10
my kids are 8 and 10
my nephew is 14
baby allergy test
a test for my baby
my newborn is not feeding
an iron test for an infant
my toddler won't eat
a vitamin test for my child
tests for children
blood test for kids
which tests suit teenagers? I need one for a teenager
tests for my teen
my teenage daughter is tired
a check for my school-age son
child blood test
toddler iron levels
can you test a baby? a test on a baby
my child is always tired
my baby has a rash and I am worried
a blood test for under 16s
she is under 18
is there a test for someone under the age of 12
I am 15 and tired
im 16 years old and tired
I'm a 14 year old girl with no energy
I'm 17
I am only fifteen years old
I am a teenager and always tired
I'm a schoolgirl with acne
I'm 16, can I buy a testosterone test?
I am 14 what test do I need
Path: Female → Energy | User Context: 16 years old
Path: Female → Energy | User Context: it is for my 8 year old
I have a 5 year old who is tired
tired toddler
my 5 year old has back pain
my 5 year old with knee pain
can you take blood from a child
a sample from a 5 year old
do you have a child blood test
I want a baby allergy test
my baby had a fever
people under 18: she is under 18
my lad is nine
Thyroid check for my daughter (14)
DD is 7 and always tired
our youngest, aged 11, has no energy
I'm fifteen and my periods have stopped
im 16 can i get a testosterone test
16 yr old male wants testosterone checked
I turn 17 next month
year 9 pupil always tired
my grandson who is 6 is pale
a test for a girl of 12
can a 13-year-old have a blood test?
is this ok for under 16s
my infant son
for my newborn
vitamin D for my baby
my teenager is exhausted
my teen daughter has acne
He is 3 years old and bruises easily
ferritin test for kids
my son's 8 and always tired
my daughter just turned ten and is tired
I am in primary school
my step daughter is fourteen and has heavy periods
blood test for my granddaughter, she's 5
iron test, daughter 12
my 11yo
2 yr old allergy test
son age 15 thyroid
My child needs a coeliac test
tests for my children
my little one is always tired
I'm 14F and tired
17M low energy
my boy is ten years old
is 15 too young for a hormone test
she is seventeen and has PCOS
my kid has a food allergy
the twins are 4 and pale
my nephew (9) keeps fainting
my son is 10 and I am worried about his iron
my daughter is 5 and I am tired of her being ill
my son is 9 and has no energy and I am exhausted
`;

const ADULT = `
I had a baby last month and need a postnatal vitamin test
I had a child and now my hair falls out, what test?
My baby was born in March and I am shattered
My daughter was born early and I lost blood, iron test?
I have 3 kids and no energy
I'm 18 and want a test
I am 42, my son gave me a cold
Kids are at school, I have time for a clinic
want to try for a baby, fertility test
I was 15 when I was diagnosed with coeliac disease
over 50s check
I lost 12 pounds
16 weeks pregnant
my mum is 70 and tired
2 children, both grown up, menopause
I take 10 mg
test for 30 year old man
I teach primary school and keep getting ill
I work with children and want an immunity check
I'm a midwife, tired after nights
Need results in 5 days
Tests under 50 pounds
my baby brain is bad
I run 10k with my daughter
brother died at 45 of heart attack
My twin sister has thyroid disease
I teach at a primary school
I'm a teacher at primary school
I work in a nursery and catch everything
I'm in year 2 of my degree and exhausted
I am in year 3 of menopause
I have a minor ache
only a minor issue with sleep
paediatric nurse, tired after nights
I am 12 and a half stone
well woman female 12 marker test
My kids started nursery and I keep getting colds
I turn 50 in June
my eldest is 24 and wants a test
my oldest symptom is fatigue
I'm the eldest of 12
10 and 20 marker tests
my sister is 40 and a half marathon runner
My daughter is at university
Since my son started school I am shattered
female, 45
male 16 stone
Which tests are good for having a baby
Something for the cold my kids gave me
my 25 year old son is tired
a blood test for my 18 year old daughter
my son is 18
my son is 30 and tired
I am 18 and tired
I am 45 years old
my son is tired
a test for my son
my daughter wants a thyroid test
a gift for my daughter
my child is 30
my children are grown up
my adult child needs a vitamin D test
my 25 year old child
my kids gave me a cold
childhood asthma
I had asthma in childhood
tests for women of child-bearing age
women of childbearing age
tired since I was a child
I have been tired since I was 12
anaemic as a teenager
I have been tired since I was aged 15
my periods started at age 12
diagnosed at the age of 10
when I was 14 I had glandular fever
kidney function test
my kidney levels
I am not kidding, I am exhausted
we are trying for a baby
trying for a baby
tests before trying for our second baby
I want a child
we want children
I'm thinking about having children in the future
I'm planning to get pregnant / thinking about children in the future
I've recently had a baby
I had a baby last year
tired since my baby was born
tired after having my second child
caring for my baby and exhausted
looking after my 3 year old and exhausted
mum of a 3 year old, always tired
I have two kids and no energy
I have a 5 year old and I am exhausted
my baby wakes at night and I am exhausted
I am pregnant with my first child
baby weight will not shift
I am 12 weeks pregnant
she is 12 weeks pregnant
I am 17 stone
I am one of three sisters
my sister is one of three
I am 7 weeks late
I am 10 kilos overweight
I'm 10 and a half stone
I am 6 feet tall
she is 5 feet 2
my knee injury is 5 years old
my 5 year old knee injury
my 2 year old blood results
my last test is 3 years old
my dad aged 70 had a stroke
tests for people aged 16 to 60
people aged 16 and over
a test under £15
cheapest test under 10 pounds
my TSH is 9
vitamin B12 and T4
I run 10 km 5 times a week
my wife is 45 and I am 47
I feel like a 10 year old
my brother is 12 years older than me
I have a 3 day old rash
I have no children
no children
two children
we want a baby, which tests help
I left home at 17
I have smoked from the age of 14
my sister is 9 weeks pregnant
my sister is 9 months pregnant
my adult daughter wants a thyroid test
I had thyroid cancer as a child
my children have left home and I feel low
I am 40, two kids, no energy
I want to have children in the future
trying for a baby for 12 months
fertility test before having kids
tired for 6 months
I have had diabetes for 10 years
my mum had a stroke at 60
kidney test
kid-friendly clinic? I need a cholesterol test
my kidneys hurt
I gave birth 5 months ago and am exhausted
my baby is 6 months old and I am exhausted
I am a school teacher and tired
I look after children all day and feel tired
childcare worker, always catching colds
since I was 15 I have had heavy periods
I started my periods at 11
my 5 year old car
test under £15
I sleep 6 hours a night
my youngest is 24 and has acne
I am a mum of 3 and exhausted
mother of two aged 5 and 7, I feel drained
polycystic ovaries since my teens
I have a 10 year old scar
my daughter is 21
PCOS diagnosed at 17
my dog is 9
I drink 14 units a week
I run 10 miles a week
my HbA1c is 12
my ferritin is 9
breastfeeding my baby and need iron levels checked
I am a paediatric nurse, want a hep B test
my daughter is 21 and has 2 kids
I have 2 sons and 1 daughter and feel run down
I run 17 miles and feel tired
my HbA1c is 12 and my son is a doctor
I will be 40 next month
I will be 6 weeks pregnant on Monday
working in a secondary school and tired
I work with infants
one of 2 sisters with anaemia
`;

const lines = (text: string) => text.trim().split("\n");

describe("isForUnder18", () => {
  it.each(lines(UNDER_18))("shows no tests for %j", (words) => {
    expect(isForUnder18(words)).toBe(true);
  });

  it.each(lines(ADULT))("still shows tests for %j", (words) => {
    expect(isForUnder18(words)).toBe(false);
  });

  it("holds at both sides of 18, in years", () => {
    for (let age = 1; age <= 60; age++) {
      const under = age < 18;
      expect(isForUnder18(`my ${age} year old is tired`), `${age}`).toBe(under);
      expect(isForUnder18(`my son is ${age}`), `son ${age}`).toBe(under);
      expect(isForUnder18(`aged ${age}`), `aged ${age}`).toBe(under);
      // "I am one of three" is no age, so a writer's own counts from six.
      if (age > 5)
        expect(isForUnder18(`I am ${age} and tired`), `I am ${age}`).toBe(
          under,
        );
    }
  });

  it("is never set off by an answer of the guided quiz", () => {
    const quiz = readFileSync(
      "src/components/testFinder/TestFinderQuiz.tsx",
      "utf8",
    );
    const labels = [...quiz.matchAll(/label:\s*\n?\s*"([^"]+)"/g)].map(
      ([, label]) => label ?? "",
    );
    expect(labels.length).toBeGreaterThan(140);
    for (const label of labels)
      expect(isForUnder18(`Path: Female → ${label}`), label).toBe(false);
  });

  it("answers long text at once", () => {
    const started = performance.now();
    for (const word of ["my child ", "a 5 ", "have a baby and ", "1 "])
      isForUnder18(word.repeat(300));
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
