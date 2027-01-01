import { LOGO } from './mark';
/** The word mark; the name itself is on the heading around it. */
export const Logo = () => <svg className="logo" viewBox={LOGO.box} aria-hidden="true"><path fill="#fff" d={LOGO.white} /><path fill="#a6f23a" d={LOGO.lime} /></svg>;
