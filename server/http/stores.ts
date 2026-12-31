import { mkdirSync } from 'node:fs';
import { openAccounts } from '../accounts.ts';
import { openLinks } from '../links.ts';
import { openDemo } from '../demo.ts';

type Accounts = ReturnType<typeof openAccounts>;
type Links = ReturnType<typeof openLinks>;
type Demo = ReturnType<typeof openDemo>;

type Cache = {
  accounts?: Accounts;
  links?: Links;
  demo?: Demo;
};

const cache: Cache = (globalThis as { __returnPairStores?: Cache }).__returnPairStores ?? {};
(globalThis as { __returnPairStores?: Cache }).__returnPairStores = cache;

function pathFor(file: string) {
  if (process.env.RETURN_PAIR_TEST) return ':memory:';
  mkdirSync('.data', { recursive: true });
  return `.data/${file}`;
}

export function getAccounts(): Accounts {
  cache.accounts ??= openAccounts(pathFor('accounts.sqlite'));
  return cache.accounts;
}

export function getLinks(): Links {
  cache.links ??= openLinks(pathFor('links.sqlite'));
  return cache.links;
}

export function getDemo(): Demo {
  cache.demo ??= openDemo(pathFor('demo.sqlite'));
  return cache.demo;
}
