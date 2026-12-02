import type { TestCase } from "../shared/types";

export interface Example {
  label: string;
  functionName: string;
  code: string;
  tests: TestCase[];
}

export const EXAMPLES: Example[] = [
  {
    label: "Binary search (off-by-one)",
    functionName: "binarySearch",
    code: `function binarySearch(arr, target) {
  let lo = 0, hi = arr.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (arr[mid] === target) return mid;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}`,
    tests: [
      { name: "last element", args: [[1, 3, 5, 7], 7], expected: 3 },
      { name: "single element", args: [[1], 1], expected: 0 },
      { name: "missing", args: [[1, 3, 5], 4], expected: -1 },
      { name: "empty", args: [[], 1], expected: -1 },
      { name: "first element", args: [[2, 4, 6, 8, 10], 2], expected: 0 },
    ],
  },
  {
    label: "FizzBuzz (wrong order)",
    functionName: "fizzBuzz",
    code: `function fizzBuzz(n) {
  if (n % 3 === 0) return "Fizz";
  if (n % 5 === 0) return "Buzz";
  if (n % 15 === 0) return "FizzBuzz";
  return String(n);
}`,
    tests: [
      { name: "15", args: [15], expected: "FizzBuzz" },
      { name: "3", args: [3], expected: "Fizz" },
      { name: "5", args: [5], expected: "Buzz" },
      { name: "7", args: [7], expected: "7" },
      { name: "30", args: [30], expected: "FizzBuzz" },
    ],
  },
  {
    label: "Palindrome (case/punctuation)",
    functionName: "isPalindrome",
    code: `function isPalindrome(str) {
  const s = str.replace(/[^a-z]/g, "").toLowerCase();
  return s === s.split("").reverse().join("");
}`,
    tests: [
      { name: "classic", args: ["A man, a plan, a canal: Panama"], expected: true },
      { name: "not palindrome", args: ["race a car"], expected: false },
      { name: "empty", args: [""], expected: true },
      { name: "mixed case", args: ["No lemon, no melon"], expected: true },
      { name: "digits differ", args: ["12345"], expected: false },
    ],
  },
  {
    label: "Array flatten (one level only)",
    functionName: "flatten",
    code: `function flatten(arr) {
  const out = [];
  for (const x of arr) {
    if (Array.isArray(x)) out.push(...x);
    else out.push(x);
  }
  return out;
}`,
    tests: [
      { name: "deep", args: [[1, [2, [3, [4]]]]], expected: [1, 2, 3, 4] },
      { name: "empty", args: [[]], expected: [] },
      { name: "flat", args: [[1, 2]], expected: [1, 2] },
      { name: "nested empties", args: [[[[]]]], expected: [] },
      { name: "mixed", args: [[[1], 2, [[3]]]], expected: [1, 2, 3] },
    ],
  },
];
