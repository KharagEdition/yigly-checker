package com.kharagedition.yiglychecker.presentation.screens.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.domain.repository.AuthRepository
import com.kharagedition.yiglychecker.domain.repository.UserRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ProfileState(
    val userName: String = "John Doe",
    val userEmail: String = "john.doe@example.com",
    val documentCount: Int = 15,
    val wordsChecked: String = "12.5K",
    val accuracy: String = "98%",
    val isLoading: Boolean = false
)

@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val userRepository: UserRepository
) : ViewModel() {

    private val _state = MutableStateFlow(ProfileState())
    val state: StateFlow<ProfileState> = _state

    init {
        loadUserProfile()
    }

    private fun loadUserProfile() {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true)
            try {
                val user = userRepository.getUserProfile()
                _state.value = _state.value.copy(
                    userName = user.name,
                    userEmail = user.email,
                    documentCount = user.documentCount,
                    wordsChecked = user.wordsChecked,
                    accuracy = user.accuracy,
                    isLoading = false
                )
            } catch (e: Exception) {
                _state.value = _state.value.copy(isLoading = false)
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            authRepository.logout()
        }
    }
}