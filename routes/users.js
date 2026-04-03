var express = require("express");
var router = express.Router();
let { checkLogin, CheckPermission } = require('../utils/authHandler')
let { userCreateValidator
    , userUpdateValidator
    , handleResultValidator } = require('../utils/validatorHandler')
let userController = require("../controllers/users");
let userModel = require("../schemas/users");
let roleModel = require("../schemas/roles");
let nodemailer = require("nodemailer");
let multer = require("multer");
let crypto = require("crypto");

const upload = multer({ storage: multer.memoryStorage() });

function generateRandomPassword(length = 16) {
    // base64url strips special chars for easy copy/paste in email.
    return crypto.randomBytes(24).toString("base64url").slice(0, length);
}

function parseImportCsv(content) {
    const lines = content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    if (lines.length < 2) {
        throw new Error("File CSV phai co header va it nhat 1 dong du lieu");
    }

    const header = lines[0].toLowerCase();
    if (header !== "username,email") {
        throw new Error("Header CSV phai dung dinh dang: username,email");
    }

    return lines.slice(1).map((line, index) => {
        const [username = "", email = ""] = line.split(",").map((item) => item.trim());
        if (!username || !email) {
            throw new Error(`Dong ${index + 2} khong hop le, can du username,email`);
        }
        return { username, email };
    });
}

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getMailTransporter() {
    const {
        MAILTRAP_HOST,
        MAILTRAP_PORT,
        MAILTRAP_USER,
        MAILTRAP_PASS
    } = process.env;

    if (!MAILTRAP_HOST || !MAILTRAP_PORT || !MAILTRAP_USER || !MAILTRAP_PASS) {
        throw new Error("Thieu cau hinh Mailtrap trong env");
    }

    return nodemailer.createTransport({
        host: MAILTRAP_HOST,
        port: Number(MAILTRAP_PORT),
        secure: false,
        pool: false,
        auth: {
            user: MAILTRAP_USER,
            pass: MAILTRAP_PASS
        }
    });
}

async function sendWelcomeEmail(transporter, fromEmail, row, plainPassword) {
    try {
        await transporter.sendMail({
            from: fromEmail,
            to: row.email,
            subject: "Tai khoan NNPTUD-C6 cua ban",
            text: `Xin chao ${row.username},\n\nTai khoan da duoc tao thanh cong.\nUsername: ${row.username}\nPassword: ${plainPassword}\n\nVui long dang nhap va doi mat khau sau lan dau su dung.`,
            html: `<p>Xin chao <b>${row.username}</b>,</p>
                   <p>Tai khoan da duoc tao thanh cong.</p>
                   <p><b>Username:</b> ${row.username}<br/>
                   <b>Password:</b> ${plainPassword}</p>
                   <p>Vui long dang nhap va doi mat khau sau lan dau su dung.</p>`
        });
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err };
    }
}


router.get("/", checkLogin, CheckPermission("ADMIN")
    , async function (req, res, next) {
        let users = await userController.GetAllUser();
        res.send(users);
    });

router.get("/:id", async function (req, res, next) {
    try {
        let result = await userModel
            .find({ _id: req.params.id, isDeleted: false })
        if (result.length > 0) {
            res.send(result);
        }
        else {
            res.status(404).send({ message: "id not found" });
        }
    } catch (error) {
        res.status(404).send({ message: "id not found" });
    }
});

router.post("/import", upload.single("file"), async function (req, res, next) {
    try {
        if (!req.file || !req.file.buffer) {
            return res.status(400).send({ message: "Vui long upload file CSV qua field 'file'" });
        }

        const csvContent = req.file.buffer.toString("utf-8");
        const importRows = parseImportCsv(csvContent);

        let roleUser = await roleModel.findOne({
            name: { $regex: /^user$/i },
            isDeleted: false
        });

        if (!roleUser) {
            roleUser = await roleModel.create({
                name: "user",
                description: "Default user role"
            });
        }

        const transporter = await getMailTransporter();
        const fromEmail = process.env.MAIL_FROM || "noreply@nnptud-c6.local";

        const result = {
            total: importRows.length,
            created: 0,
            skipped: 0,
            mailed: 0,
            mailFailed: 0,
            items: []
        };

        // Mailtrap free tier: giới hạn số email/giây. Gửi tuần tự + delay lớn.
        const mailSendDelayMs = Number(process.env.MAIL_SEND_DELAY_MS || 3500);

        for (const row of importRows) {
            const existed = await userModel.findOne({
                $or: [{ username: row.username }, { email: row.email }]
            });

            if (existed) {
                result.skipped += 1;
                result.items.push({
                    username: row.username,
                    email: row.email,
                    status: "skipped",
                    reason: "Username hoac email da ton tai"
                });
                continue;
            }

            const plainPassword = generateRandomPassword(16);
            const newUser = userController.CreateAnUser(
                row.username,
                plainPassword,
                row.email,
                roleUser._id
            );
            await newUser.save();
            result.created += 1;

            let mailOk = false;
            let lastMailErr = null;
            const maxAttempts = 4;
            for (let attempt = 1; attempt <= maxAttempts; attempt++) {
                const sendResult = await sendWelcomeEmail(
                    transporter,
                    fromEmail,
                    row,
                    plainPassword
                );
                if (sendResult.ok) {
                    mailOk = true;
                    result.mailed += 1;
                    result.items.push({
                        username: row.username,
                        email: row.email,
                        status: "created"
                    });
                    break;
                }
                lastMailErr = sendResult.error;
                const msg = (sendResult.error && sendResult.error.message) || "";
                const isRateLimit = /550|Too many emails|rate/i.test(msg);
                if (attempt < maxAttempts && isRateLimit) {
                    await delay(mailSendDelayMs * attempt);
                    continue;
                }
                break;
            }

            if (!mailOk) {
                result.mailFailed += 1;
                result.items.push({
                    username: row.username,
                    email: row.email,
                    status: "created_no_mail",
                    reason: (lastMailErr && lastMailErr.message) || "Send mail failed"
                });
            }

            if (mailSendDelayMs > 0) {
                await delay(mailSendDelayMs);
            }
        }

        res.send(result);
    } catch (err) {
        res.status(400).send({ message: err.message });
    }
});

router.post("/", userCreateValidator, handleResultValidator,
    async function (req, res, next) {
        try {
            let newItem = userController.CreateAnUser(
                req.body.username,
                req.body.password, req.body.email, req.body.fullName,
                req.body.avatarUrl, req.body.role, req.body.status, req.body.loginCount
            )
            await newItem.save();

            // populate cho đẹp
            let saved = await userModel
                .findById(newItem._id)
            res.send(saved);
        } catch (err) {
            res.status(400).send({ message: err.message });
        }
    });

router.put("/:id", userUpdateValidator, handleResultValidator, async function (req, res, next) {
    try {
        let id = req.params.id;
        //c1
        let updatedItem = await
            userModel.findByIdAndUpdate(id, req.body, { new: true });

        if (!updatedItem)
            return res.status(404).send({ message: "id not found" });
        //c2
        // let updatedItem = await userModel.findById(id);
        // if (updatedItem) {
        //     let keys = Object.keys(req.body);
        //     for (const key of keys) {
        //         getUser[key] = req.body[key]
        //     }
        // }
        // await updatedItem.save()
        let populated = await userModel
            .findById(updatedItem._id)
        res.send(populated);
    } catch (err) {
        res.status(400).send({ message: err.message });
    }
});

router.delete("/:id", async function (req, res, next) {
    try {
        let id = req.params.id;
        let updatedItem = await userModel.findByIdAndUpdate(
            id,
            { isDeleted: true },
            { new: true }
        );
        if (!updatedItem) {
            return res.status(404).send({ message: "id not found" });
        }
        res.send(updatedItem);
    } catch (err) {
        res.status(400).send({ message: err.message });
    }
});

module.exports = router;