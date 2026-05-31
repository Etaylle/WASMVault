import { InMemoryRunRepository } from '../../src/persistence/InMemoryRunRepository';
import { runRepositoryContractSpecs } from '../helpers/runRepositoryContract';

runRepositoryContractSpecs('InMemoryRunRepository', async () => new InMemoryRunRepository());
