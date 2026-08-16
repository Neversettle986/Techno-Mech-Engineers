import dbConnect from './mongoose';
import SubmissionModel, { ISubmission } from '@/models/Submission';
import fs from 'fs';
import path from 'path';

export interface Submission {
    id: string;
    name: string;
    email: string;
    phone: string;
    company?: string;
    subject: string;
    message: string;
    date: string;
    status: 'new' | 'pending' | 'contacted';
}

const mapDocToSubmission = (doc: ISubmission): Submission => {
    return {
        id: doc._id.toString(),
        name: doc.name,
        email: doc.email,
        phone: doc.phone,
        company: doc.company,
        subject: doc.subject,
        message: doc.message,
        date: doc.createdAt.toISOString(),
        status: doc.status
    };
};

const submissionsFilePath = path.join(process.cwd(), 'data', 'submissions.json');

const getLocalSubmissions = (): Submission[] => {
    try {
        if (fs.existsSync(submissionsFilePath)) {
            const fileData = fs.readFileSync(submissionsFilePath, 'utf8');
            return JSON.parse(fileData);
        }
    } catch (err) {
        console.error("Failed to read local submissions file:", err);
    }
    return [];
};

const saveLocalSubmissions = (submissions: Submission[]) => {
    try {
        fs.writeFileSync(submissionsFilePath, JSON.stringify(submissions, null, 2), 'utf8');
    } catch (err) {
        console.error("Failed to write local submissions file:", err);
    }
};

export const getSubmissions = async (): Promise<Submission[]> => {
    try {
        await dbConnect();
        const docs = await SubmissionModel.find({}).sort({ createdAt: -1 });

        const now = new Date();
        const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

        const updates = docs.filter(doc => doc.status === 'new' && doc.createdAt < twentyFourHoursAgo);

        if (updates.length > 0) {
            await SubmissionModel.updateMany(
                { _id: { $in: updates.map(d => d._id) } },
                { $set: { status: 'pending' } }
            );
            // Refresh data
            const updatedDocs = await SubmissionModel.find({}).sort({ createdAt: -1 });
            return updatedDocs.map(mapDocToSubmission);
        }

        return docs.map(mapDocToSubmission);
    } catch (error: any) {
        console.warn("MongoDB connection failed. Falling back to local data/submissions.json:", error.message);
        return getLocalSubmissions();
    }
};

export const addSubmission = async (submission: Omit<Submission, 'id' | 'date' | 'status'>): Promise<Submission> => {
    try {
        await dbConnect();
        const doc = await SubmissionModel.create(submission);
        return mapDocToSubmission(doc);
    } catch (error: any) {
        console.warn("MongoDB connection failed. Falling back to local data/submissions.json for add:", error.message);
        const local = getLocalSubmissions();
        const newSubmission: Submission = {
            id: Math.random().toString(36).substring(2, 11),
            name: submission.name,
            email: submission.email,
            phone: submission.phone,
            company: submission.company,
            subject: submission.subject,
            message: submission.message,
            date: new Date().toISOString(),
            status: 'new'
        };
        local.unshift(newSubmission);
        saveLocalSubmissions(local);
        return newSubmission;
    }
};

export const updateSubmission = async (id: string, updates: Partial<Submission>): Promise<Submission | null> => {
    try {
        await dbConnect();
        const doc = await SubmissionModel.findByIdAndUpdate(id, updates, { new: true });
        return doc ? mapDocToSubmission(doc) : null;
    } catch (error: any) {
        console.warn("MongoDB connection failed. Falling back to local data/submissions.json for update:", error.message);
        const local = getLocalSubmissions();
        const idx = local.findIndex(s => s.id === id);
        if (idx !== -1) {
            local[idx] = { ...local[idx], ...updates };
            saveLocalSubmissions(local);
            return local[idx];
        }
        return null;
    }
};

export const deleteSubmission = async (id: string): Promise<void> => {
    try {
        await dbConnect();
        await SubmissionModel.findByIdAndDelete(id);
    } catch (error: any) {
        console.warn("MongoDB connection failed. Falling back to local data/submissions.json for delete:", error.message);
        const local = getLocalSubmissions();
        const updated = local.filter(s => s.id !== id);
        saveLocalSubmissions(updated);
    }
};

export const deleteSubmissions = async (ids: string[]): Promise<void> => {
    try {
        await dbConnect();
        await SubmissionModel.deleteMany({ _id: { $in: ids } });
    } catch (error: any) {
        console.warn("MongoDB connection failed. Falling back to local data/submissions.json for bulk delete:", error.message);
        const local = getLocalSubmissions();
        const updated = local.filter(s => !ids.includes(s.id));
        saveLocalSubmissions(updated);
    }
};
