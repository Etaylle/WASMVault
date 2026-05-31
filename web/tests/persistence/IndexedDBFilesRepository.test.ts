import '../helpers/indexedDBSetup';

import {
  DEFAULT_FILES_DB_NAME,
  IndexedDBFilesRepository,
} from '../../src/persistence/IndexedDBFilesRepository';
import { filesRepositoryContractSpecs } from '../helpers/filesRepositoryContract';

let dbCounter = 0;

async function freshRepository(): Promise<IndexedDBFilesRepository> {
  dbCounter += 1;
  return IndexedDBFilesRepository.open(`${DEFAULT_FILES_DB_NAME}-test-${dbCounter}`);
}

filesRepositoryContractSpecs('IndexedDBFilesRepository', freshRepository);
