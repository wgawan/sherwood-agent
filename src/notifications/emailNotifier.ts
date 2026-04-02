import nodemailer from "nodemailer";
import { access } from "node:fs/promises";
import { constants } from "node:fs";

import type { EmailConfig } from "../types.js";

export interface EmailMessage {
  subject: string;
  text: string;
}

export class EmailNotifier {
  private readonly transporter;

  constructor(private readonly config: EmailConfig) {
    this.transporter =
      config.transport === "sendmail"
        ? nodemailer.createTransport({
            sendmail: true,
            newline: "unix",
            path: config.sendmailPath ?? "/usr/sbin/sendmail"
          })
        : nodemailer.createTransport({
            host: config.host,
            port: config.port,
            secure: config.secure ?? false,
            auth:
              config.userEnvVar &&
              config.passwordEnvVar &&
              process.env[config.userEnvVar] &&
              process.env[config.passwordEnvVar]
                ? {
                    user: process.env[config.userEnvVar],
                    pass: process.env[config.passwordEnvVar]
                  }
                : undefined
          });
  }

  async send(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.config.from,
      to: this.config.to.join(", "),
      subject: message.subject,
      text: message.text
    });
  }

  async verify(): Promise<void> {
    if (this.config.transport === "sendmail") {
      await access(this.config.sendmailPath ?? "/usr/sbin/sendmail", constants.X_OK);
      return;
    }
    await this.transporter.verify();
  }
}
