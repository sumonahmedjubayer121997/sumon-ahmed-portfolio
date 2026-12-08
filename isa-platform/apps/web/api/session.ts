import { defaultContext } from '../server/context';
import { session } from '../server/endpoints';

const handle = (request: Request): Promise<Response> => session(request, defaultContext());
export { handle as GET, handle as POST, handle as DELETE };
