package com.kharagedition.yiglychecker.presentation.screens.login

import com.google.firebase.auth.FirebaseAuthException
import io.mockk.every
import io.mockk.mockk

/** FirebaseException's constructor calls android.text.TextUtils, so tests use a mock with the code. */
fun authException(code: String): FirebaseAuthException = mockk { every { errorCode } returns code }
