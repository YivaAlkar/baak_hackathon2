import pandas as pd
import random

# Read the CSV
df = pd.read_csv('address_data.csv')

# Add container_count column (1-3 containers per address)
df['container_count'] = [random.randint(1, 3) for _ in range(len(df))]

# Save back
df.to_csv('address_data.csv', index=False)
print(f"✅ Added container_count to {len(df)} addresses")
print(df.head(10))
