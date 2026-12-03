import { urlContract } from '@afa/url-state/testing';
import { LINKS, RELEASED } from './__testing__/released';
import { workspaceUrl } from './workspace-url';

urlContract('the workspace URL', workspaceUrl, { released: RELEASED, links: LINKS });
