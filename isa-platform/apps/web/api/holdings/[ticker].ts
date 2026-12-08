import { defaultContext } from '../../server/context';
import { holdingDetail } from '../../server/endpoints';

export function GET(request: Request): Promise<Response> {
  return holdingDetail(request, defaultContext());
}
