import countries from './countries.generated.json' with { type: 'json' };
import { createHandler } from './routing.mjs';
export default { fetch: createHandler(countries) };
