import os
import sys
import numpy as np
import seaborn as sns
import matplotlib.pyplot as plt
from campaign_manager import CampaignManager, run_mcmc

def run_analysis(output_path):
    print("Initializing Autonomous Campaign...")
    cm = CampaignManager()
    
    # Run a full campaign of 10 experiments to get realistic convergence
    for i in range(10):
        print(f"Running Experiment {i+1}/10...")
        cm.step()
        
    print("Campaign finished. Running high-density MCMC (20,000 steps) for identifiability analysis...")
    
    # Run a much larger chain for smooth KDE contour plots
    # We use a tuned proposal width based on the final adaptive std
    theta_chain, valid_chain, acc_rate = run_mcmc(
        cm.history, 
        cm.q_opt, 
        sigma_prop=cm.current_q_std, 
        n_steps=20000, 
        burn_in=2000
    )
    
    print(f"MCMC Finished. Acceptance Rate: {acc_rate*100:.1f}%")
    
    # Compute correlation matrix on the physical parameters
    corr_matrix = np.corrcoef(theta_chain, rowvar=False)
    
    # Find the top 3 highest correlated distinct pairs
    pairs = []
    n_params = len(cm.param_names)
    for i in range(n_params):
        for j in range(i+1, n_params):
            pairs.append((np.abs(corr_matrix[i, j]), i, j, corr_matrix[i, j]))
            
    pairs.sort(reverse=True, key=lambda x: x[0])
    top_pairs = pairs[:3]
    
    print("Top correlated parameter pairs (Identifiability issues):")
    for abs_r, i, j, r in top_pairs:
        print(f"{cm.param_names[i]} <-> {cm.param_names[j]}: r = {r:.3f}")
        
    # Plotting
    sns.set_theme(style="darkgrid")
    fig, axes = plt.subplots(1, 3, figsize=(18, 5))
    fig.suptitle("Structural Identifiability Analysis (20,000 step MCMC Posterior KDE)", fontsize=16)
    
    for idx, (abs_r, i, j, r) in enumerate(top_pairs):
        ax = axes[idx]
        x_data = theta_chain[:, i]
        y_data = theta_chain[:, j]
        
        # 2D Kernel Density Estimate plot (Contour plot)
        sns.kdeplot(x=x_data, y=y_data, cmap="rocket_r", fill=True, ax=ax)
        
        # Mark the hidden true value
        true_x = cm.theta_true[i]
        true_y = cm.theta_true[j]
        ax.plot(true_x, true_y, marker='*', color='cyan', markersize=12, label='Hidden True Value')
        
        ax.set_title(f"r = {r:.3f}")
        ax.set_xlabel(cm.param_names[i])
        ax.set_ylabel(cm.param_names[j])
        ax.legend()

    plt.tight_layout()
    plt.savefig(output_path, dpi=150)
    print(f"Plot saved to {output_path}")

if __name__ == "__main__":
    out_path = sys.argv[1] if len(sys.argv) > 1 else "corner_plot.png"
    run_analysis(out_path)
