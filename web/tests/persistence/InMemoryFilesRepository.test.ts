import { InMemoryFilesRepository } from '../../src/persistence/InMemoryFilesRepository';
import { filesRepositoryContractSpecs } from '../helpers/filesRepositoryContract';

filesRepositoryContractSpecs('InMemoryFilesRepository', async () => new InMemoryFilesRepository());
