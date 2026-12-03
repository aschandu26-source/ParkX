import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJunitCases, parseNunitCases } from './server.mjs';

test('JUnit report parser preserves actual outcomes, duration, and failure detail', () => {
  const cases = parseJunitCases(
    '<testsuite><testcase classname="Parking &amp; rates" name="quote" time="0.125">' +
      '<failure message="expected &quot;10&quot;">Assertion failed</failure>' +
      '</testcase><testcase name="not-run" time="0.001"><skipped/></testcase>' +
      '<testcase name="ok" time="0.01"/></testsuite>',
    'JUnit',
  );

  assert.deepEqual(cases.map(({ status }) => status), ['Failed', 'Skipped', 'Passed']);
  assert.equal(cases[0].className, 'Parking & rates');
  assert.equal(cases[0].durationSeconds, 0.125);
  assert.match(cases[0].failure, /expected "10"/);
  assert.match(cases[0].failure, /Assertion failed/);
});

test('NUnit TRX parser maps real outcomes and TimeSpan durations', () => {
  const cases = parseNunitCases(
    '<TestRun><Results>' +
      '<UnitTestResult testName="books slot" testId="a1" outcome="Passed" duration="00:00:02.5000000" />' +
      '<UnitTestResult testName="rejects invalid input" testId="a2" outcome="Failed" duration="00:00:00.2500000">' +
      '<Output><ErrorInfo><Message>Bad request expected</Message><StackTrace>line 42</StackTrace></ErrorInfo></Output>' +
      '</UnitTestResult>' +
      '<UnitTestResult testName="pending" testId="a3" outcome="NotExecuted" duration="00:00:00" />' +
      '</Results></TestRun>',
  );

  assert.deepEqual(cases.map(({ status }) => status), ['Passed', 'Failed', 'Skipped']);
  assert.equal(cases[0].durationSeconds, 2.5);
  assert.equal(cases[1].failure, 'Bad request expected\nline 42');
});
