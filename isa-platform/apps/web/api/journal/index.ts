import { defaultContext } from '../../server/context';
import { journal } from '../../server/endpoints';

const handle = (request: Request): Promise<Response> => journal(request, defaultContext());
export { handle as GET, handle as POST };
