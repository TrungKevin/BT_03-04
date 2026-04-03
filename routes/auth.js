var express = require('express');
var router = express.Router();
let userController = require('../controllers/users')
let { RegisterValidator, handleResultValidator, ChangPasswordValidator } = require('../utils/validatorHandler')
let bcrypt = require('bcrypt')
let jwt = require('jsonwebtoken')
let { checkLogin } = require('../utils/authHandler')
let crypto = require('crypto')
let { sendMail } = require('../utils/senMailHandler')
let cartSchema = require('../schemas/carts')
let mongoose = require('mongoose')

/* GET home page. */
router.post('/register', RegisterValidator, handleResultValidator, async function (req, res, next) {
    let session = await mongoose.startSession();
    session.startTransaction()
    try {
        let newUser = userController.CreateAnUser(
            req.body.username,
            req.body.password,
            req.body.email,
            "69aa8360450df994c1ce6c4c"
        );
        await newUser.save({ session })
        let newCart = new cartSchema({
            user: newUser._id
        })
        await newCart.save({ session });
        await newCart.populate('user')
        await session.commitTransaction()
        await session.endSession()
        res.send({
            message: "dang ki thanh cong"
        })
    } catch (error) {
        await session.abortTransaction()
        await session.endSession()
        res.status(404).send({
            message: error.message
        })
    }
});
router.post('/login', async function (req, res, next) {
    let { username, password } = req.body;
    let getUser = await userController.FindByUsername(username);
    if (!getUser) {
        res.status(403).send("tai khoan khong ton tai")
    } else {
        if (getUser.lockTime && getUser.lockTime > Date.now()) {
            res.status(403).send("tai khoan dang bi ban");
            return;
        }
        if (bcrypt.compareSync(password, getUser.password)) {
            await userController.SuccessLogin(getUser);
            let token = jwt.sign({
                id: getUser._id
            }, "secret", {
                expiresIn: '30d'
            })
            res.cookie('token_login_tungNT', token, {
                maxAge: 30 * 24 * 60 * 60 * 1000,
                httpOnly: true,
                secure: false
            });
            res.send(token)
        } else {
            await userController.FailLogin(getUser);
            res.status(403).send("thong tin dang nhap khong dung")
        }
    }

});
router.get('/me', checkLogin, function (req, res, next) {
    res.send(req.user)
})
router.post("changepassword", checkLogin, ChangPasswordValidator, function (req, res, next) {
    let { oldpassword, newpassword } = req.body;
    let user = req.user;
    if (bcrypt.compareSync(oldpassword, user.password)) {
        user.password = newpassword;
        user.save();
    }
    res.send("da doi pass");
})
router.post("/logout", checkLogin, function (req, res, next) {
    res.cookie('token_login_tungNT', null, {
        maxAge: 0,
        httpOnly: true,
        secure: false
    })
    res.send("logout")
})
router.post('/forgotpassword', async function (req, res, next) {
    let email = req.body.email;
    let user = await userController.FindByEmail(email);
    if (user) {
        user.resetPasswordToken = crypto.randomBytes(32).toString('hex');
        user.resetPasswordTokenExp = new Date(Date.now() + 10 * 60 * 1000);
        await user.save();
        let url = "http://localhost:3000/api/v1/auth/resetpassword/" + user.resetPasswordToken;
        await sendMail(user.email, url);
    }
    res.send("check mail de biet")
})
router.post('/resetpassword/:token', async function (req, res, next) {
    let { password } = req.body;
    let token = req.params.token;
    let user = await userController.FindByToken(token);
    if (!user) {
        res.status(404).send("token sai")
    } else {
        if (user.resetPasswordTokenExp > Date.now()) {
            user.password = password;
            user.resetPasswordToken = null;
            user.resetPasswordTokenExp = null;
            await user.save();
        }
    }
})

// Change password endpoint
const { body } = require('express-validator')
router.put('/changepassword',
    checkLogin,
    body('newpassword').isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minNumbers: 1,
        minUppercase: 1,
        minSymbols: 1
    }).withMessage('Mật khẩu mới phải đủ mạnh!'),
    async function(req, res, next) {
        const { oldpassword, newpassword } = req.body;
        const user = req.user;
        const bcrypt = require('bcrypt');
        // Kiểm tra dữ liệu đầu vào
        if (!oldpassword || !newpassword || !user || !user.password) {
            return res.status(400).send({ message: 'Thiếu dữ liệu!' });
        }
        // Kiểm tra oldpassword
        if (!bcrypt.compareSync(oldpassword, user.password)) {
            return res.status(400).send({ message: 'Mật khẩu cũ không đúng!' });
        }
        // Hash và cập nhật mật khẩu mới
        user.password = bcrypt.hashSync(newpassword, 10);
        await user.save();
        res.send({ message: 'Đổi mật khẩu thành công!' });
    }
)

module.exports = router;
