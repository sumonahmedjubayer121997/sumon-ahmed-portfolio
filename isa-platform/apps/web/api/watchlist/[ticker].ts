import { defaultContext } from '../../server/context';
import { watchlistItem } from '../../server/endpoints';

const handle = (request: Request): Promise<Response> => watchlistItem(request, defaultContext());
export { handle as PUT, handle as DELETE };
