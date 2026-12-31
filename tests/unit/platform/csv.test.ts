import { expect, test } from "vitest";

import { toCsv } from "~/platform/utils/csv";

test("quotes special characters and keeps text from running as a formula", () => {
  const csv = toCsv([
    ["Trần, An", 'Say "hi"', "a\nb", null],
    ["=1+1", "@SUM(A1)", "+15065550100", -2],
  ]);

  expect(csv).toBe(
    '\uFEFF"Trần, An","Say ""hi""","a\nb",\r\n\'=1+1,\'@SUM(A1),+15065550100,-2\r\n',
  );
});
