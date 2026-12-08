import { defaultContext } from '../server/context';
import { health } from '../server/health';

const handle = (request: Request): Promise<Response> => health(request, defaultContext);
export { handle as GET, handle as HEAD };
