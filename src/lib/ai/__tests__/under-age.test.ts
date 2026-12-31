import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isForUnder18 } from "../../../../supabase/functions/_shared/under-age";

const UNDER_18 = `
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
`;

const ADULT = `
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
