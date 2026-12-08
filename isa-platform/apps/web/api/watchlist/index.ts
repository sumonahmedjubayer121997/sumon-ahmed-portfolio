import { defaultContext } from '../../server/context';
import { watchlist } from '../../server/endpoints';

const handle = (request: Request): Promise<Response> => watchlist(request, defaultContext());
export { handle as GET };
