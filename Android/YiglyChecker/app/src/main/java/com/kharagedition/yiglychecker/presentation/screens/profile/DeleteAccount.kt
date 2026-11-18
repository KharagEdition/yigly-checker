package com.kharagedition.yiglychecker.presentation.screens.profile

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.EmailAuthProvider
import com.google.firebase.auth.GoogleAuthProvider
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.repository.SignInProvider
import com.kharagedition.yiglychecker.ui.theme.bw
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * Delete account (AND-IOS-18): type DELETE, confirm it's you (the Google account chooser again, or
 * the password), then the app calls `DELETE /v1/user`. The server needs a sign-in from the last 5
 * minutes; if it says REAUTH_REQUIRED the dialog asks to confirm again. Emailing support stays as a
 * fallback.
 */
@Composable
internal fun DeleteAccountDialog(
    provider: SignInProvider,
    email: String,
    deleting: Boolean,
    error: DeleteError?,
    onDismiss: () -> Unit,
    onDelete: (AuthCredential) -> Unit,
    onReauthFailed: (DeleteError?) -> Unit,
    onEmailSupport: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var typed by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    val word = stringResource(R.string.p_delete_word)
    val needsPassword = provider == SignInProvider.EMAIL
    val ready = !deleting && typed.trim().equals(word, ignoreCase = true) && (!needsPassword || password.isNotEmpty())
    val red = MaterialTheme.colorScheme.error

    AlertDialog(
        onDismissRequest = { if (!deleting) onDismiss() },
        containerColor = bw.panel,
        title = { Text(stringResource(R.string.p_delete_title), color = bw.ink, fontWeight = FontWeight.SemiBold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.p_delete_body, word), color = bw.ink2, fontSize = 14.sp)
                OutlinedTextField(
                    value = typed,
                    onValueChange = { typed = it },
                    singleLine = true,
                    enabled = !deleting,
                    placeholder = { Text(word, color = bw.ink3) },
                    modifier = Modifier.fillMaxWidth()
                )
                when (provider) {
                    SignInProvider.EMAIL -> {
                        Text(stringResource(R.string.p_delete_password), color = bw.ink2, fontSize = 14.sp)
                        OutlinedTextField(
                            value = password,
                            onValueChange = { password = it },
                            singleLine = true,
                            enabled = !deleting,
                            label = { Text(stringResource(R.string.p_delete_password_label)) },
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    else -> Text(stringResource(R.string.p_delete_google), color = bw.ink2, fontSize = 14.sp)
                }
                if (deleting) Text(stringResource(R.string.p_deleting), color = bw.ink2, fontSize = 14.sp)
                error?.let { Text(stringResource(it.messageRes()), color = red, fontSize = 14.sp) }
                TextButton(onClick = onEmailSupport, enabled = !deleting) {
                    Text(stringResource(R.string.p_delete_by_email), color = bw.ink2)
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = ready,
                onClick = {
                    if (needsPassword) {
                        onDelete(EmailAuthProvider.getCredential(email, password))
                    } else {
                        scope.launch {
                            val credential = googleReauth(context)
                            if (credential != null) onDelete(credential) else onReauthFailed(null)
                        }
                    }
                }
            ) {
                Text(stringResource(R.string.p_delete_account), color = if (ready) red else bw.ink3, fontWeight = FontWeight.SemiBold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !deleting) { Text(stringResource(R.string.s_cancel), color = bw.ink2) }
        }
    )
}

private fun DeleteError.messageRes(): Int = when (this) {
    DeleteError.REAUTH -> R.string.p_delete_err_reauth
    DeleteError.WRONG_PASSWORD -> R.string.p_delete_err_password
    DeleteError.NETWORK -> R.string.p_delete_err_network
    DeleteError.OTHER -> R.string.p_delete_err_other
}

/** The Google account chooser again, for a fresh sign-in. Null when cancelled or unavailable. */
private suspend fun googleReauth(context: Context): AuthCredential? = try {
    val option = GetSignInWithGoogleOption.Builder(context.getString(R.string.default_web_client_id)).build()
    val result = CredentialManager.create(context)
        .getCredential(context, GetCredentialRequest.Builder().addCredentialOption(option).build())
    val credential = result.credential
    if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
        GoogleAuthProvider.getCredential(GoogleIdTokenCredential.createFrom(credential.data).idToken, null)
    } else null
} catch (e: CancellationException) {
    throw e
} catch (_: GetCredentialCancellationException) {
    null
} catch (_: Exception) {
    null
}
