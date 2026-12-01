import { federalBankParser } from './federal-bank.parser.js';
import { genericBankParser } from './generic-bank.parser.js';
import { hdfcBankParser } from './hdfc-bank.parser.js';

const PARSERS = [federalBankParser, hdfcBankParser, genericBankParser];

export function selectBankParser(message, sender) {
  return PARSERS.find((parser) => parser.canParse(message, sender)) || genericBankParser;
}

export { federalBankParser, hdfcBankParser, genericBankParser };
