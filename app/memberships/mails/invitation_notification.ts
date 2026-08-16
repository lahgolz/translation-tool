import { BaseMail } from '@adonisjs/mail';

import type Invitation from '../models/invitation.ts';

export default class InvitationNotification extends BaseMail {
	subject = 'You have been invited';

	constructor(
		private invitation: Invitation,
		readonly invitationUrl: string,
	) {
		super();
	}

	prepare() {
		const scope = this.invitation.project ? this.invitation.project.name : 'all projects';

		this.message.to(this.invitation.email);
		this.message.subject(`You have been invited to ${scope}`);
		this.message.htmlView('emails/invitation', { invitationUrl: this.invitationUrl, scope });
		this.message.textView('emails/invitation_text', { invitationUrl: this.invitationUrl, scope });
	}
}
