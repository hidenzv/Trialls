import { z } from "zod";
import chalk from 'chalk';
import dotenv from 'dotenv';
dotenv.config();

function validateEnvLocal(schema) {
    const result = schema.loose().safeParse(process.env);
    if (!result.success) {
        console.error(chalk.red('✖︎ ENV VAR →'), result.error);
        process.exit(1);
    }
    console.log(chalk.green('Environment variables loaded ✓'));
    return result.data;
}

export const env = validateEnvLocal(z.object({
    BOT_TOKEN: z.string("Discord Bot Token is required").min(1),
    WEBHOOK_LOGS_URL: z.string().url().optional(),
    GUILD_ID: z.string().optional(),
    MONGO_URI: z.string().optional(),
    DATABASE_NAME: z.string().optional()
}));
