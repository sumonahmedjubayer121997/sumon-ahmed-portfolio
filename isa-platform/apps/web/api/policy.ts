import { defaultContext } from '../server/context';
import { policy } from '../server/endpoints';

const handle = (request: Request): Promise<Response> => policy(request, defaultContext());
export { handle as POST };
