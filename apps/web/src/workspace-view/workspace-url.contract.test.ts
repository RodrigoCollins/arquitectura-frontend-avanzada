import { urlContract } from '@afa/url-state/testing';
import { LINKS, RELEASED } from './__testing__/released';
import { viewOf, workspaceUrl } from './workspace-url';

urlContract('the workspace URL', workspaceUrl, {
  released: RELEASED,
  links: LINKS,
  meaning: viewOf,
});
