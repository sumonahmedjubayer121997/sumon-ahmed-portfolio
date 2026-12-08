import { defaultContext } from '../server/context';
import { usage } from '../server/endpoints';

const handle = (request: Request): Promise<Response> => usage(request, defaultContext);
export { handle as GET, handle as POST };
