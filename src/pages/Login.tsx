import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Card, message, Typography, Space, Image } from 'antd';
import { UserOutlined, LockOutlined, CloudServerOutlined, PhoneOutlined, MailOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { getCaptcha, register, login, verifyReset, resetPassword } from '../api/auth';

type Mode = 'login' | 'register' | 'reset';
type ResetStep = 'verify' | 'setPassword';

interface LoginFormValues {
  username: string;
  password: string;
  uuid: string;
  code: string;
}

interface RegisterFormValues {
  username: string;
  password: string;
  name: string;
  phone: string;
  uuid: string;
  code: string;
}

interface ResetVerifyFormValues {
  username: string;
  phone: string;
  uuid: string;
  code: string;
}

interface ResetPasswordFormValues {
  resetToken: string;
  newPassword: string;
  confirmPassword: string;
}

const { Title } = Typography;

const Login: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [resetStep, setResetStep] = useState<ResetStep>('verify');
  const [captcha, setCaptcha] = useState({ uuid: '', img: '' });
  const [, setCaptchaLoading] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [loginForm] = Form.useForm();
  const [registerForm] = Form.useForm();
  const [resetVerifyForm] = Form.useForm();
  const [resetPasswordForm] = Form.useForm();

  // 获取验证码
  const fetchCaptcha = async () => {
    setCaptchaLoading(true);
    try {
      const res = await getCaptcha();
      if (res.code === 200) {
        setCaptcha({ uuid: res.data.uuid, img: res.data.img });
      }
    } catch (error) {
      console.error('获取验证码失败:', error);
    } finally {
      setCaptchaLoading(false);
    }
  };

  // 初始加载和模式切换时获取验证码
  useEffect(() => {
    fetchCaptcha();
  }, [mode]);

  // 当captcha.uuid更新时，更新表单中的uuid字段
  useEffect(() => {
    if (captcha.uuid) {
      if (mode === 'login') {
        loginForm.setFieldsValue({ uuid: captcha.uuid });
      } else if (mode === 'register') {
        registerForm.setFieldsValue({ uuid: captcha.uuid });
      } else if (mode === 'reset' && resetStep === 'verify') {
        resetVerifyForm.setFieldsValue({ uuid: captcha.uuid });
      }
    }
  }, [captcha.uuid, mode, resetStep, loginForm, registerForm, resetVerifyForm]);

  // 当mode切换到reset时，重置resetStep
  useEffect(() => {
    if (mode === 'reset') {
      setResetStep('verify');
      setResetToken('');
    }
  }, [mode]);

  // 登录
  const handleLogin = async (values: LoginFormValues) => {
    setLoading(true);
    try {
      const res = await login(values);
      // 保存 Token 和用户信息
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('username', res.data.username);
      localStorage.setItem('name', res.data.name || res.data.username);
      message.success('登录成功');
      navigate('/');
    } catch (error: any) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  // 注册
  const handleRegister = async (values: RegisterFormValues) => {
    setLoading(true);
    try {
      const res = await register(values);
      if (res.code === 200) {
        message.success('注册成功，请登录');
        setMode('login');
      }
    } catch (error: any) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  // 验证重置身份
  const handleVerifyReset = async (values: ResetVerifyFormValues) => {
    setLoading(true);
    try {
      const res = await verifyReset(values);
      if (res.code === 200) {
        message.success('身份验证成功');
        setResetToken(res.data.resetToken);
        setResetStep('setPassword');
      }
    } catch (error: any) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  // 执行重置密码
  const handleResetPassword = async (values: ResetPasswordFormValues) => {
    setLoading(true);
    try {
      const res = await resetPassword({
        resetToken: values.resetToken,
        newPassword: values.newPassword
      });
      if (res.code === 200) {
        message.success('密码重置成功，请重新登录');
        setMode('login');
        setResetStep('verify');
        setResetToken('');
      }
    } catch (error: any) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'linear-gradient(135deg, #001529 0%, #003A70 100%)' }}>
      <Card 
        style={{ width: 420, boxShadow: '0 8px 24px rgba(0,0,0,0.2)', borderRadius: 8 }}
        styles={{ body: { padding: '40px 32px' } }}
      >
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <CloudServerOutlined style={{ fontSize: 48, color: '#1890ff' }} />
          <Title level={3} style={{ marginTop: 12, marginBottom: 4 }}>LabLinkAI</Title>
          <Typography.Text type="secondary">实验室智能云盘管理系统</Typography.Text>
        </div>

        {/* 登录表单 */}
        {mode === 'login' && (
          <Form name="login" form={loginForm} onFinish={handleLogin} size="large" layout="vertical">
            <Form.Item 
              name="username" 
              rules={[{ required: true, message: '请输入用户名' }]}
            >
              <Input prefix={<UserOutlined />} placeholder="用户名" />
            </Form.Item>
            
            <Form.Item 
              name="password" 
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <Input.Password prefix={<LockOutlined />} placeholder="密码" />
            </Form.Item>

            <Form.Item 
              name="code" 
              rules={[{ required: true, message: '请输入验证码' }]}
            >
              <Space style={{ width: '100%' }}>
                <Input prefix={<MailOutlined />} placeholder="验证码" style={{ flex: 1 }} />
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Image 
                    src={captcha.img} 
                    alt="验证码" 
                    style={{ width: 100, height: 40, cursor: 'pointer' }}
                    onClick={fetchCaptcha}
                    preview={false} // 禁用图片预览，只保留刷新功能
                  />
                </div>
              </Space>
            </Form.Item>

            <Form.Item name="uuid" hidden initialValue={captcha.uuid}>
              <Input type="hidden" />
            </Form.Item>

            <Form.Item style={{ marginBottom: 0 }}>
              <Button type="primary" htmlType="submit" block loading={loading} style={{ height: 44, fontSize: 16 }}>
                登 录
              </Button>
            </Form.Item>
          </Form>
        )}

        {/* 注册表单 */}
        {mode === 'register' && (
          <Form name="register" form={registerForm} onFinish={handleRegister} size="large" layout="vertical">
            <Form.Item 
              name="username" 
              rules={[{ required: true, message: '请输入用户名' }]}
            >
              <Input prefix={<UserOutlined />} placeholder="用户名" />
            </Form.Item>
            
            <Form.Item 
              name="password" 
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <Input.Password prefix={<LockOutlined />} placeholder="密码" />
            </Form.Item>

            <Form.Item 
              name="confirmPassword" 
              dependencies={['password']}
              rules={[
                { required: true, message: '请确认密码' },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue('password') === value) {
                      return Promise.resolve();
                    }
                    return Promise.reject(new Error('两次输入的密码不一致'));
                  },
                }),
              ]}
            >
              <Input.Password prefix={<LockOutlined />} placeholder="确认密码" />
            </Form.Item>

            <Form.Item 
              name="name" 
              rules={[{ required: true, message: '请输入姓名' }]}
            >
              <Input prefix={<UserOutlined />} placeholder="姓名" />
            </Form.Item>

            <Form.Item 
              name="phone" 
              rules={[{ required: true, message: '请输入手机号' }]}
            >
              <Input prefix={<PhoneOutlined />} placeholder="手机号" />
            </Form.Item>

            <Form.Item 
              name="code" 
              rules={[{ required: true, message: '请输入验证码' }]}
            >
              <Space style={{ width: '100%' }}>
                <Input prefix={<MailOutlined />} placeholder="验证码" style={{ flex: 1 }} />
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Image 
                    src={captcha.img} 
                    alt="验证码" 
                    style={{ width: 100, height: 40, cursor: 'pointer' }}
                    onClick={fetchCaptcha}
                    preview={false} // 禁用图片预览，只保留刷新功能
                  />
                </div>
              </Space>
            </Form.Item>

            <Form.Item name="uuid" hidden initialValue={captcha.uuid}>
              <Input type="hidden" />
            </Form.Item>

            <Form.Item style={{ marginBottom: 0 }}>
              <Button type="primary" htmlType="submit" block loading={loading} style={{ height: 44, fontSize: 16 }}>
                注 册
              </Button>
            </Form.Item>
          </Form>
        )}

        {/* 重置密码表单 */}
        {mode === 'reset' && resetStep === 'verify' && (
          <Form name="reset-verify" form={resetVerifyForm} onFinish={handleVerifyReset} size="large" layout="vertical">
            <Form.Item 
              name="username" 
              rules={[{ required: true, message: '请输入用户名' }]}
            >
              <Input prefix={<UserOutlined />} placeholder="用户名" />
            </Form.Item>
            
            <Form.Item 
              name="phone" 
              rules={[{ required: true, message: '请输入手机号' }]}
            >
              <Input prefix={<PhoneOutlined />} placeholder="手机号" />
            </Form.Item>

            <Form.Item 
              name="code" 
              rules={[{ required: true, message: '请输入验证码' }]}
            >
              <Space style={{ width: '100%' }}>
                <Input prefix={<MailOutlined />} placeholder="验证码" style={{ flex: 1 }} />
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Image 
                    src={captcha.img} 
                    alt="验证码" 
                    style={{ width: 100, height: 40, cursor: 'pointer' }}
                    onClick={fetchCaptcha}
                    preview={false} // 禁用图片预览，只保留刷新功能
                  />
                </div>
              </Space>
            </Form.Item>

            <Form.Item name="uuid" hidden initialValue={captcha.uuid}>
              <Input type="hidden" />
            </Form.Item>

            <Form.Item style={{ marginBottom: 0 }}>
              <Button type="primary" htmlType="submit" block loading={loading} style={{ height: 44, fontSize: 16 }}>
                验证身份
              </Button>
            </Form.Item>
          </Form>
        )}

        {mode === 'reset' && resetStep === 'setPassword' && (
          <Form name="reset-password" form={resetPasswordForm} onFinish={handleResetPassword} size="large" layout="vertical">
            <Form.Item 
              name="resetToken" 
              hidden 
              initialValue={resetToken}
            >
              <Input type="hidden" />
            </Form.Item>

            <Form.Item 
              name="newPassword" 
              rules={[{ required: true, message: '请输入新密码' }]}
            >
              <Input.Password prefix={<LockOutlined />} placeholder="新密码" />
            </Form.Item>

            <Form.Item 
              name="confirmPassword" 
              dependencies={['newPassword']}
              rules={[
                { required: true, message: '请确认密码' },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue('newPassword') === value) {
                      return Promise.resolve();
                    }
                    return Promise.reject(new Error('两次输入的密码不一致'));
                  },
                }),
              ]}
            >
              <Input.Password prefix={<LockOutlined />} placeholder="确认密码" />
            </Form.Item>

            <Form.Item style={{ marginBottom: 0 }}>
              <Button type="primary" htmlType="submit" block loading={loading} style={{ height: 44, fontSize: 16 }}>
                重置密码
              </Button>
            </Form.Item>

            <Form.Item style={{ marginTop: 16, textAlign: 'center' }}>
              <Typography.Text type="secondary" style={{ cursor: 'pointer' }} onClick={() => setResetStep('verify')}>
                返回验证身份
              </Typography.Text>
            </Form.Item>
          </Form>
        )}

        {/* 切换链接 */}
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          {mode === 'login' && (
            <Space size="middle">
              <Typography.Text type="secondary" style={{ cursor: 'pointer' }} onClick={() => setMode('register')}>
                立即注册
              </Typography.Text>
              <Typography.Text type="secondary">|</Typography.Text>
              <Typography.Text type="secondary" style={{ cursor: 'pointer' }} onClick={() => setMode('reset')}>
                忘记密码
              </Typography.Text>
            </Space>
          )}
          {mode === 'register' && (
            <Space size="middle">
              <Typography.Text type="secondary" style={{ cursor: 'pointer' }} onClick={() => setMode('login')}>
                已有账号，去登录
              </Typography.Text>
            </Space>
          )}
          {mode === 'reset' && (
            <Space size="middle">
              <Typography.Text type="secondary" style={{ cursor: 'pointer' }} onClick={() => setMode('login')}>
                去登录
              </Typography.Text>
            </Space>
          )}
        </div>

        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>© 2026 LabLinkAI Team. All rights reserved.</Typography.Text>
        </div>
      </Card>
    </div>
  );
};

export default Login;