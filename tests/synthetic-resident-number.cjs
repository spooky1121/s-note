'use strict';
// Builds a resident-number shaped test value whose check digit is computed at
// run time, so no checksum-valid literal is stored in the repository (S1-02).
// Synthetic only; never use a real person's number.
const WEIGHTS = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
function checkDigit(twelveDigits) {
  const sum = [...twelveDigits].reduce((total, digit, index) => total + Number(digit) * WEIGHTS[index], 0);
  return (11 - sum % 11) % 10;
}
function syntheticResidentNumber(front, back6) {
  if (!/^\d{6}$/.test(front) || !/^[1-4]\d{5}$/.test(back6)) throw new Error('syntheticResidentNumber needs 6 + 6 digits');
  return front + '-' + back6 + checkDigit(front + back6);
}
module.exports = { syntheticResidentNumber, checkDigit };
