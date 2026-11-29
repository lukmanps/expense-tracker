import { federalBankParser } from './federal-bank.parser.js';
import { genericBankParser } from './generic-bank.parser.js';

const PARSERS = [federalBankParser, genericBankParser];

export function selectBankParser(message, sender) {
  return PARSERS.find((parser) => parser.canParse(message, sender)) || genericBankParser;
}

export { federalBankParser, genericBankParser };
