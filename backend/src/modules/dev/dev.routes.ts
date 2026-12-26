import { devInbox } from '../../services/email.js';
import { apiModule } from '../../utils/http.js';

/** Mounted only outside production (see app.ts). Lets a developer read the emails that would have been sent. */
export const devModule = apiModule('/dev', 'Development');
devModule.get('/emails', { access: 'public', summary: 'Development inbox. Does not exist in production' }, async () => devInbox);
