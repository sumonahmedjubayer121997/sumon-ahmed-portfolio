import { defaultContext } from '../../../server/context';
import { journalReconsider } from '../../../server/endpoints';

const handle = (request: Request): Promise<Response> => journalReconsider(request, defaultContext());
export { handle as POST };
