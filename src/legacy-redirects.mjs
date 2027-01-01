// @ts-check
import { SITE_PAGES, documentId } from './site/docs.ts';

/**
 * The old site's proposal URLs, `/proposals/<Snapshot proposal id>`, and the
 * `/proposals/<n>-L` page that now shows each one. The old site listed the 16
 * passed Snapshot proposals of superbenefit.eth and used each proposal's id as
 * its slug; n is the proposal's position in governance-server's
 * data/snapshot.json, oldest first. This map is fixed: the Snapshot space is
 * closed and its proposals don't change.
 *
 * Astro serves each as a 301 redirect, and a redirect takes precedence over
 * the on-demand /proposals/[slug] route.
 */
const snapshotIds = [
	'QmPj8MMEtqyKmPTZMJAMhfJGDRKmPHtdDybuBKhfr6VQyf',
	'QmY2tFVbVc7qQMazSHk38aBRXy9ZyPiH32k5MgiFoMHWSu',
	'0x163c2bd331d5063dd72a7448108c06994c21a6fb2c3b6bb649e2a19f6bea50cf',
	'0x9ebbe3691c77702045f2bc54b1802a0dca611973625b81b87c3dc61bd12b2df9',
	'0xea9e21e6fa554defcaeeda76e47bc59f63bcdec8177a4dba63b68511c87dc364',
	'0x648b9dbacdf3c99ce546d04410368caf0c577958d7e5616a257f69088a00f42e',
	'0x8e89784b520c90e43299c40fa1751b0a1ed01711259a0bdcf57bfc90bf201b01',
	'0x2655966a94aca19a82e2a0e0806cf0bdea8974ce5a159b9c8fc6bbf0b5ec3c63',
	'0x2301700340ba5308ae61346ce43ac4d22ab853b9f53603e7a3da050b3f11adbd',
	'0x6420220ff7a19d6669942475776ef298daa70f4267ccb92a344afc91ceff64e7',
	'0xac14863c9e78397efe863507044d1f56bcaaff636798a1a3b6c81d99200af81d',
	'0x01945919505c4ea17fbdc0611e65330c525a0b5a014cc5eff56c05d6416fb849',
	'0x877a1bed548b7ee6e50a2ec677b2510754deef5fa50209c9b65fec726d880506',
	'0xdee77e3d0c41591bec2b880928755295a3bb4658a7950a95a7e954cac6c189c2',
	'0x9dd77215645359e1d5b0abe9e2e1fe89ad7f184cd86d1af1bcc3724e7eaaf5e0',
	'0x404acde25b27aea2cc585bf9ddb5a01b386d5d120d57aaa4c300f088d37bab91',
];

/**
 * The governing bodies' older pages: `/administration/`, and `/governance/` and
 * `/governance/<server key>`, and where each body lives now. The DAO's body
 * has no slug, so its old page used its plugin address.
 */
const bodyPages = {
	'/governance': '/',
	'/governance/sbp': '/community/',
	'/governance/0xebfe24114b17c662181447ae7176063c09148bf7': '/dao/',
	'/governance/gcp': '/general-circle/',
	'/governance/admin': '/members/#admin',
	'/proposals/templates': '/policies/#templates',
	'/administration': '/general-circle/',
};

/** The repository's folder pages and its legal facts, which the site's own pages replace. */
const replacedPages = Object.fromEntries(
	Object.entries(SITE_PAGES)
		.map(([path, href]) => [`/${documentId(path)}`, href])
		.filter(([address, href]) => address !== '/index' && href !== `${address}/`),
);

/** Governance documents that moved, or that another page replaced. */
const documentPages = {
	'/policies/platforms/hats': '/policies/#records',
	'/policies/platforms/hats/role-advice-policy': '/policies/operations/authority-delegation/',
	'/policies/platforms/role-amendment-policy': '/policies/operations/authority-delegation/',
	'/policies/metagovernance/voting-policy': '/policies/metagovernance/decision-making-policy/',
	'/policies/metagovernance/amendment-policy': '/policies/metagovernance/decision-making-policy/',
	'/policies/metagovernance/state/proposal-archive-template': '/policies/metagovernance/state/repository-update-policy/',
};

/** @type {Record<string, string>} */
export const legacyRedirects = {
	...Object.fromEntries(snapshotIds.map((id, index) => [`/proposals/${id}`, `/proposals/${index + 1}-L`])),
	...bodyPages,
	...replacedPages,
	...documentPages,
};
