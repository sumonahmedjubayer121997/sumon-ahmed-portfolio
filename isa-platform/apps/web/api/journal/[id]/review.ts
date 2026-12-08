import { defaultContext } from '../../../server/context';
import { journalReview } from '../../../server/endpoints';

const handle = (request: Request): Promise<Response> => journalReview(request, defaultContext());
export { handle as POST };
